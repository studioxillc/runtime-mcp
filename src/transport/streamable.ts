import { Worker } from 'worker_threads';
import { Request, Response } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { randomUUID } from 'crypto';

export class StreamableProxyTransport {
  // Map of package names (IDs) to their active transports
  private activeTransports: Map<string, StreamableHTTPServerTransport> = new Map();

  /**
   * Get or create a transport for a specific package worker.
   */
  getTransport(packageId: string, worker: Worker): StreamableHTTPServerTransport {
    if (this.activeTransports.has(packageId)) {
      return this.activeTransports.get(packageId)!;
    }

    // Stateful transport - generates session IDs
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID()
    });

    // 1. Forward parsed SDK messages to the worker's stdin with JSON-RPC framing
    transport.onmessage = (message) => {
      const payload = JSON.stringify(message);
      const byteLen = Buffer.byteLength(payload, 'utf-8');
      worker.stdin.write(`Content-Length: ${byteLen}\r\n\r\n${payload}`);
    };

    transport.onerror = (error) => {
      console.error(`[Transport ${packageId}] Error:`, error);
    };

    transport.onclose = () => {
      console.log(`[Transport ${packageId}] Closed`);
    };

    // 2. Read worker stdout, parse JSON-RPC framing, and send to SDK transport
    let buffer = Buffer.alloc(0);
    worker.stdout.on('data', (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      
      while (true) {
        const headerEnd = buffer.indexOf('\r\n\r\n');
        if (headerEnd === -1) break;

        const headerStr = buffer.slice(0, headerEnd).toString('utf-8');
        const match = headerStr.match(/Content-Length:\s*(\d+)/i);
        if (!match) {
          // Invalid framing, skip past it
          buffer = buffer.slice(headerEnd + 4);
          continue;
        }

        const contentLength = parseInt(match[1], 10);
        if (buffer.length < headerEnd + 4 + contentLength) {
          break; // Wait for more data
        }

        const payload = buffer.slice(headerEnd + 4, headerEnd + 4 + contentLength);
        buffer = buffer.slice(headerEnd + 4 + contentLength);

        try {
          const message = JSON.parse(payload.toString('utf-8'));
          transport.send(message).catch(err => {
             console.error(`[Transport ${packageId}] Failed to send message:`, err);
          });
        } catch (e) {
          console.error(`[Transport ${packageId}] Failed to parse JSON-RPC payload:`, e);
        }
      }
    });

    // Also proxy stderr for logging
    worker.stderr.on('data', (chunk: Buffer) => {
      console.log(`[Worker ${packageId} stderr]`, chunk.toString());
    });

    this.activeTransports.set(packageId, transport);
    return transport;
  }

  /**
   * Remove a transport if the worker is stopped
   */
  removeTransport(packageId: string) {
    const t = this.activeTransports.get(packageId);
    if (t) {
      t.close().catch(console.error);
      this.activeTransports.delete(packageId);
    }
  }
}

export const streamableProxy = new StreamableProxyTransport();
