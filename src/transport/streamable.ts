import type { ChildProcess } from 'child_process';
import type { IncomingMessage, ServerResponse } from 'http';
import { randomUUID } from 'crypto';
import { StringDecoder } from 'string_decoder';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js';

interface TransportFailure {
  status: number;
  message: string;
}

interface ManagedTransport {
  transport: StreamableHTTPServerTransport;
  child: ChildProcess;
  exited: boolean;
  exitReason: string | null;
  waiters: Set<(failure: TransportFailure) => void>;
  timedOutRequestIds: Set<string | number>;
}

const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;

function getRequestTimeoutMs(overrideMs?: number): number {
  if (typeof overrideMs === 'number' && overrideMs > 0) {
    return overrideMs;
  }
  const envVal = process.env.MCP_REQUEST_TIMEOUT_MS;
  if (envVal) {
    const parsed = Number(envVal);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return DEFAULT_REQUEST_TIMEOUT_MS;
}

export function extractRequestId(parsedBody: unknown): string | number | null {
  if (parsedBody && typeof parsedBody === 'object' && !Array.isArray(parsedBody)) {
    const id = (parsedBody as Record<string, unknown>).id;
    if (typeof id === 'string' || typeof id === 'number') {
      return id;
    }
  }
  return null;
}

function extractRequestIds(parsedBody: unknown): Array<string | number> {
  const items = Array.isArray(parsedBody) ? parsedBody : [parsedBody];
  const ids: Array<string | number> = [];
  for (const item of items) {
    if (item && typeof item === 'object' && 'method' in item && 'id' in item) {
      const id = (item as Record<string, unknown>).id;
      if (typeof id === 'string' || typeof id === 'number') {
        ids.push(id);
      }
    }
  }
  return ids;
}

export function sendJsonRpcError(
  res: ServerResponse,
  status: number,
  message: string,
  id: string | number | null = null,
  code: number = -32000
): void {
  if (res.headersSent || res.writableEnded) {
    return;
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(
    JSON.stringify({
      jsonrpc: '2.0',
      error: { code, message },
      id,
    })
  );
}

function isChildUnusable(child: ChildProcess): boolean {
  return (
    child.exitCode !== null ||
    child.signalCode !== null ||
    child.killed ||
    !child.stdin ||
    child.stdin.destroyed ||
    !child.stdin.writable ||
    !child.stdout ||
    child.stdout.destroyed
  );
}

export class StreamableProxyTransport {
  // Map of package IDs to their active managed transports
  private activeTransports: Map<string, ManagedTransport> = new Map();
  private requestTimeoutMs?: number;

  constructor(options?: { requestTimeoutMs?: number }) {
    this.requestTimeoutMs = options?.requestTimeoutMs;
  }

  private createEntry(packageId: string, child: ChildProcess): ManagedTransport {
    if (!child.stdin || !child.stdout) {
      throw new Error(`Child process for ${packageId} does not have piped stdio streams`);
    }

    // Use JSON response mode so HTTP status/headers are not sent until the child responds,
    // allowing us to return proper 502/503/504 errors if the child crashes or times out.
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      enableJsonResponse: true,
    });

    const entry: ManagedTransport = {
      transport,
      child,
      exited: false,
      exitReason: null,
      waiters: new Set(),
      timedOutRequestIds: new Set(),
    };

    const failEntry = (reason: string, status: number = 502) => {
      if (entry.exited) {
        return;
      }
      entry.exited = true;
      entry.exitReason = reason;

      if (this.activeTransports.get(packageId) === entry) {
        this.activeTransports.delete(packageId);
      }

      const failure: TransportFailure = { status, message: reason };
      for (const notify of entry.waiters) {
        notify(failure);
      }
      entry.waiters.clear();

      transport.close().catch(() => {});
    };

    // 1. Forward parsed SDK messages to child stdin as newline-delimited JSON
    child.stdin.on('error', (err) => {
      console.error(`[Process ${packageId} stdin] Error:`, err);
      failEntry(`MCP server stdin error: ${err.message}`, 502);
    });

    transport.onmessage = (message: JSONRPCMessage) => {
      const stdin = child.stdin;
      if (!stdin || stdin.destroyed || !stdin.writable || entry.exited) {
        const reason = entry.exitReason ?? `MCP server ${packageId} stdin is unavailable`;
        failEntry(reason, 502);
        return;
      }

      try {
        const line = JSON.stringify(message) + '\n';
        stdin.write(line, 'utf8', (err) => {
          if (err) {
            console.error(`[Transport ${packageId}] Failed to write to child stdin:`, err);
            failEntry(`Failed to write to MCP server stdin: ${err.message}`, 502);
          }
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[Transport ${packageId}] Error sending message to child:`, err);
        failEntry(`Failed to send message to MCP server: ${msg}`, 502);
      }
    };

    transport.onerror = (error) => {
      console.error(`[Transport ${packageId}] Error:`, error);
    };

    transport.onclose = () => {
      console.log(`[Transport ${packageId}] Closed`);
      if (this.activeTransports.get(packageId) === entry) {
        this.activeTransports.delete(packageId);
      }
    };

    // 2. Read child stdout as newline-delimited JSON and forward to SDK transport
    const decoder = new StringDecoder('utf8');
    let lineBuffer = '';

    const processLine = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line) {
        return;
      }

      try {
        const message = JSON.parse(line) as JSONRPCMessage;
        if (
          message &&
          typeof message === 'object' &&
          'id' in message &&
          (typeof message.id === 'string' || typeof message.id === 'number') &&
          entry.timedOutRequestIds.has(message.id)
        ) {
          entry.timedOutRequestIds.delete(message.id);
          return;
        }

        if (!entry.exited) {
          transport.send(message).catch((err) => {
            console.error(`[Transport ${packageId}] Failed to send message:`, err);
          });
        }
      } catch (e) {
        console.error(`[Transport ${packageId}] Failed to parse JSON-RPC line:`, e);
      }
    };

    child.stdout.on('data', (chunk: Buffer | string) => {
      lineBuffer += typeof chunk === 'string' ? chunk : decoder.write(chunk);
      let newlineIdx = lineBuffer.indexOf('\n');
      while (newlineIdx !== -1) {
        const line = lineBuffer.slice(0, newlineIdx);
        lineBuffer = lineBuffer.slice(newlineIdx + 1);
        processLine(line);
        newlineIdx = lineBuffer.indexOf('\n');
      }
    });

    child.stdout.on('end', () => {
      lineBuffer += decoder.end();
      if (lineBuffer.trim()) {
        processLine(lineBuffer);
      }
      lineBuffer = '';
    });

    // Proxy stderr for logging
    if (child.stderr) {
      child.stderr.on('data', (chunk: Buffer) => {
        console.log(`[Process ${packageId} stderr]`, chunk.toString('utf8'));
      });
    }

    // 3. Handle child process error/exit and clean up cached transport
    child.on('error', (err) => {
      failEntry(`MCP server process error: ${err.message}`, 502);
    });

    child.on('exit', (code, signal) => {
      const detail = signal ? `signal ${signal}` : `code ${code}`;
      failEntry(`MCP server process exited unexpectedly (${detail})`, 502);
    });

    this.activeTransports.set(packageId, entry);
    return entry;
  }

  private getOrCreateEntry(packageId: string, child: ChildProcess): ManagedTransport {
    const existing = this.activeTransports.get(packageId);
    if (existing) {
      if (!existing.exited && existing.child === child && !isChildUnusable(child)) {
        return existing;
      }
      this.removeTransport(packageId);
    }
    return this.createEntry(packageId, child);
  }

  /**
   * Get or create a Streamable HTTP transport for a specific package child process.
   */
  getTransport(packageId: string, child: ChildProcess): StreamableHTTPServerTransport {
    return this.getOrCreateEntry(packageId, child).transport;
  }

  /**
   * Handle an incoming HTTP request for a package child process with exit/error/timeout protection.
   */
  async handleRequest(
    packageId: string,
    child: ChildProcess,
    req: IncomingMessage,
    res: ServerResponse,
    parsedBody?: unknown
  ): Promise<void> {
    const requestId = extractRequestId(parsedBody);

    if (isChildUnusable(child)) {
      this.removeTransport(packageId);
      sendJsonRpcError(res, 503, `MCP server process for ${packageId} is not running`, requestId);
      return;
    }

    const entry = this.getOrCreateEntry(packageId, child);
    if (entry.exited) {
      this.removeTransport(packageId);
      sendJsonRpcError(
        res,
        502,
        entry.exitReason ?? `MCP server process for ${packageId} has exited`,
        requestId
      );
      return;
    }

    const pendingRequestIds = req.method === 'POST' ? extractRequestIds(parsedBody) : [];
    const shouldTimeout = req.method === 'POST' && pendingRequestIds.length > 0;
    const timeoutMs = getRequestTimeoutMs(this.requestTimeoutMs);

    let waiter: ((failure: TransportFailure) => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    type RaceResult =
      | { kind: 'done' }
      | { kind: 'failure'; failure: TransportFailure }
      | { kind: 'timeout' };

    const failurePromise = new Promise<RaceResult>((resolve) => {
      waiter = (failure) => resolve({ kind: 'failure', failure });
      entry.waiters.add(waiter);
    });

    const races: Array<Promise<RaceResult>> = [failurePromise];

    if (shouldTimeout) {
      const timeoutPromise = new Promise<RaceResult>((resolve) => {
        timer = setTimeout(() => resolve({ kind: 'timeout' }), timeoutMs);
        timer.unref();
      });
      races.push(timeoutPromise);
    }

    const transportPromise = entry.transport
      .handleRequest(req, res, parsedBody)
      .then<RaceResult>(() => ({ kind: 'done' }));

    // Prevent unhandled rejection if failure/timeout wins the race
    transportPromise.catch(() => {});
    races.push(transportPromise);

    try {
      const outcome = await Promise.race(races);

      if (outcome.kind === 'failure') {
        sendJsonRpcError(res, outcome.failure.status, outcome.failure.message, requestId);
      } else if (outcome.kind === 'timeout') {
        for (const id of pendingRequestIds) {
          entry.timedOutRequestIds.add(id);
        }
        sendJsonRpcError(
          res,
          504,
          `MCP server request for ${packageId} timed out after ${timeoutMs}ms`,
          requestId
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to handle MCP request';
      sendJsonRpcError(res, 502, msg, requestId);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      if (waiter !== undefined) {
        entry.waiters.delete(waiter);
      }
    }
  }

  /**
   * Remove a transport when the child process is stopped or unregistered.
   */
  removeTransport(packageId: string): void {
    const entry = this.activeTransports.get(packageId);
    if (!entry) {
      return;
    }
    this.activeTransports.delete(packageId);
    if (!entry.exited) {
      entry.exited = true;
      entry.exitReason = `MCP server ${packageId} was stopped`;
      const failure: TransportFailure = { status: 503, message: entry.exitReason };
      for (const notify of entry.waiters) {
        notify(failure);
      }
      entry.waiters.clear();
    }
    entry.transport.close().catch(() => {});
  }
}

export const streamableProxy = new StreamableProxyTransport();
