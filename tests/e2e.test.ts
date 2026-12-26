import { describe, expect, test, beforeAll, afterAll } from 'bun:test';
import { spawn, execFileSync, type ChildProcess } from 'child_process';
import { existsSync } from 'fs';
import fs from 'fs/promises';
import net from 'net';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '..');
const DIST_ENTRY = join(REPO_ROOT, 'dist', 'index.js');

async function getFreePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close(() => reject(new Error('Failed to acquire free port')));
        return;
      }
      const { port } = addr;
      srv.close((err) => (err ? reject(err) : resolvePort(port)));
    });
  });
}

async function waitForServer(baseUrl: string, timeoutMs: number = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/registry`, {
        signal: AbortSignal.timeout(1000),
      });
      if (res.ok) {
        return;
      }
    } catch (err) {
      lastError = err;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Server at ${baseUrl} did not become ready in time: ${String(lastError)}`);
}

async function parseMcpResponse(res: Response): Promise<Record<string, any>> {
  const contentType = res.headers.get('content-type') ?? '';
  const rawText = await res.text();

  if (contentType.includes('application/json')) {
    return JSON.parse(rawText);
  }

  if (contentType.includes('text/event-stream')) {
    const dataLines = rawText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice('data:'.length).trim())
      .filter((l) => l.length > 0);

    for (let i = dataLines.length - 1; i >= 0; i--) {
      try {
        return JSON.parse(dataLines[i]);
      } catch {
        // continue
      }
    }
    throw new Error(`No JSON-RPC payload found in SSE stream: ${rawText}`);
  }

  throw new Error(`Unexpected Content-Type '${contentType}' with body: ${rawText}`);
}

async function stopChildProcess(child: ChildProcess | undefined): Promise<void> {
  if (!child || child.exitCode !== null || child.signalCode !== null) {
    return;
  }
  await new Promise<void>((resolveStop) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolveStop();
    };
    child.once('exit', done);
    child.once('error', done);
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
      done();
    }, 3000);
    timer.unref();
    try {
      child.kill('SIGTERM');
    } catch {
      done();
    }
  });
}

describe('E2E: runtime-mcp Streamable HTTP over child processes', () => {
  let serverProc: ChildProcess | undefined;
  let tmpDir: string;
  let baseUrl: string;

  beforeAll(async () => {
    // Always build dist/index.js so E2E tests exercise the current source
    execFileSync('bun', ['run', 'build'], { cwd: REPO_ROOT, stdio: 'pipe' });

    tmpDir = await fs.mkdtemp(join(tmpdir(), 'runtime-mcp-e2e-'));
    const cacheDir = join(tmpDir, '.mcp-packages');
    const cacheNodeModules = join(cacheDir, 'node_modules');
    await fs.mkdir(cacheNodeModules, { recursive: true });
    await fs.writeFile(
      join(cacheDir, 'package.json'),
      JSON.stringify({ name: 'mcp-dynamic-packages', version: '1.0.0' }, null, 2)
    );

    // Pre-link @modelcontextprotocol/server-everything from devDependencies if installed locally
    // so E2E tests do not depend on network access during CI.
    const localEverything = join(
      REPO_ROOT,
      'node_modules',
      '@modelcontextprotocol',
      'server-everything'
    );
    if (existsSync(localEverything)) {
      const scopeDir = join(cacheNodeModules, '@modelcontextprotocol');
      await fs.mkdir(scopeDir, { recursive: true });
      await fs.symlink(localEverything, join(scopeDir, 'server-everything'), 'dir');
    }

    // Fixture 1: exits with code 1 when receiving input (mid-request crash)
    const crashPkgDir = join(cacheNodeModules, 'fake-crash-mcp');
    await fs.mkdir(crashPkgDir, { recursive: true });
    await fs.writeFile(
      join(crashPkgDir, 'package.json'),
      JSON.stringify(
        {
          name: 'fake-crash-mcp',
          version: '1.0.0',
          type: 'module',
          bin: { 'fake-crash-mcp': 'index.js' },
        },
        null,
        2
      )
    );
    await fs.writeFile(
      join(crashPkgDir, 'index.js'),
      `process.stdin.resume();\nprocess.stdin.once('data', () => { process.exit(1); });\n`
    );

    // Fixture 2: exits immediately on startup
    const deadOnStartDir = join(cacheNodeModules, 'fake-dead-mcp');
    await fs.mkdir(deadOnStartDir, { recursive: true });
    await fs.writeFile(
      join(deadOnStartDir, 'package.json'),
      JSON.stringify(
        {
          name: 'fake-dead-mcp',
          version: '1.0.0',
          type: 'module',
          bin: 'index.js',
        },
        null,
        2
      )
    );
    await fs.writeFile(join(deadOnStartDir, 'index.js'), `process.exit(1);\n`);

    // Fixture 3: crashes once on first request, then answers normally after restart
    const flakyPkgDir = join(cacheNodeModules, 'fake-flaky-mcp');
    const flakyMarker = join(tmpDir, 'flaky-crashed-once');
    await fs.mkdir(flakyPkgDir, { recursive: true });
    await fs.writeFile(
      join(flakyPkgDir, 'package.json'),
      JSON.stringify(
        {
          name: 'fake-flaky-mcp',
          version: '1.0.0',
          type: 'module',
          bin: { 'fake-flaky-mcp': 'index.js' },
        },
        null,
        2
      )
    );
    await fs.writeFile(
      join(flakyPkgDir, 'index.js'),
      `import fs from 'fs';
import readline from 'readline';
const marker = ${JSON.stringify(flakyMarker)};
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  if (!fs.existsSync(marker)) {
    fs.writeFileSync(marker, '1');
    process.exit(1);
  }
  const msg = JSON.parse(trimmed);
  if (msg.method === 'initialize') {
    process.stdout.write(JSON.stringify({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        serverInfo: { name: 'fake-flaky-mcp', version: '1.0.0' }
      }
    }) + '\\n');
  }
});
`
    );

    // Fixture 4: hangs without responding (tests request timeout)
    const hangPkgDir = join(cacheNodeModules, 'fake-hang-mcp');
    await fs.mkdir(hangPkgDir, { recursive: true });
    await fs.writeFile(
      join(hangPkgDir, 'package.json'),
      JSON.stringify(
        {
          name: 'fake-hang-mcp',
          version: '1.0.0',
          type: 'module',
          bin: 'index.js',
        },
        null,
        2
      )
    );
    await fs.writeFile(join(hangPkgDir, 'index.js'), `process.stdin.resume();\n`);

    const port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;

    serverProc = spawn('node', [DIST_ENTRY], {
      cwd: tmpDir,
      env: {
        ...process.env,
        PORT: String(port),
        MCP_REQUEST_TIMEOUT_MS: '5000',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    await waitForServer(baseUrl, 15_000);
  }, 30_000);

  afterAll(async () => {
    await stopChildProcess(serverProc);
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  }, 15_000);

  test(
    'registers @modelcontextprotocol/server-everything and completes initialize -> initialized -> tools/list',
    async () => {
      // 1. Register package
      const regRes = await fetch(`${baseUrl}/api/registry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'everything',
          packageName: '@modelcontextprotocol/server-everything',
        }),
        signal: AbortSignal.timeout(30_000),
      });
      expect(regRes.status).toBe(201);

      const mcpUrl = `${baseUrl}/mcp/everything`;
      const mcpHeaders = {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      };

      // 2. MCP initialize
      const initRes = await fetch(mcpUrl, {
        method: 'POST',
        headers: mcpHeaders,
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-03-26',
            capabilities: {},
            clientInfo: {
              name: 'runtime-mcp-e2e',
              version: '1.0.0',
            },
          },
        }),
        signal: AbortSignal.timeout(15_000),
      });

      expect(initRes.status).toBe(200);
      const sessionId = initRes.headers.get('mcp-session-id');
      expect(sessionId).toBeTruthy();

      const initBody = await parseMcpResponse(initRes);
      expect(initBody.jsonrpc).toBe('2.0');
      expect(initBody.id).toBe(1);
      expect(initBody.result).toBeDefined();
      expect(typeof initBody.result.protocolVersion).toBe('string');
      expect(initBody.result.protocolVersion.length).toBeGreaterThan(0);
      expect(initBody.result.serverInfo).toBeDefined();
      expect(typeof initBody.result.serverInfo.name).toBe('string');

      const negotiatedProtocolVersion = initBody.result.protocolVersion;

      // 3. Send notifications/initialized
      const notifRes = await fetch(mcpUrl, {
        method: 'POST',
        headers: {
          ...mcpHeaders,
          'mcp-session-id': sessionId!,
          'mcp-protocol-version': negotiatedProtocolVersion,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          method: 'notifications/initialized',
        }),
        signal: AbortSignal.timeout(10_000),
      });
      expect([200, 202, 204]).toContain(notifRes.status);

      // 4. Send tools/list
      const toolsRes = await fetch(mcpUrl, {
        method: 'POST',
        headers: {
          ...mcpHeaders,
          'mcp-session-id': sessionId!,
          'mcp-protocol-version': negotiatedProtocolVersion,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/list',
          params: {},
        }),
        signal: AbortSignal.timeout(15_000),
      });

      expect(toolsRes.status).toBe(200);
      const toolsBody = await parseMcpResponse(toolsRes);
      expect(toolsBody.jsonrpc).toBe('2.0');
      expect(toolsBody.id).toBe(2);
      expect(toolsBody.result).toBeDefined();
      expect(Array.isArray(toolsBody.result.tools)).toBe(true);
      expect(toolsBody.result.tools.length).toBeGreaterThan(0);

      // 5. Unregister and stop cleanly
      const delRes = await fetch(`${baseUrl}/api/registry/everything`, {
        method: 'DELETE',
        signal: AbortSignal.timeout(10_000),
      });
      expect(delRes.status).toBe(200);
    },
    35_000
  );

  test(
    'returns 502/503 with JSON-RPC error when child server crashes while handling a request',
    async () => {
      const regRes = await fetch(`${baseUrl}/api/registry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'crasher',
          packageName: 'fake-crash-mcp',
        }),
        signal: AbortSignal.timeout(10_000),
      });
      expect(regRes.status).toBe(201);

      const res = await fetch(`${baseUrl}/mcp/crasher`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 10,
          method: 'initialize',
          params: {
            protocolVersion: '2025-03-26',
            capabilities: {},
            clientInfo: { name: 'e2e', version: '1.0.0' },
          },
        }),
        signal: AbortSignal.timeout(10_000),
      });

      expect([502, 503]).toContain(res.status);
      const body = await res.json();
      expect(body.jsonrpc).toBe('2.0');
      expect(body.error).toBeDefined();
      expect(typeof body.error.message).toBe('string');

      await fetch(`${baseUrl}/api/registry/crasher`, {
        method: 'DELETE',
        signal: AbortSignal.timeout(10_000),
      });
    },
    15_000
  );

  test(
    'returns 502/503 with JSON-RPC error when child server exits immediately on startup',
    async () => {
      const regRes = await fetch(`${baseUrl}/api/registry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'dead-on-start',
          packageName: 'fake-dead-mcp',
        }),
        signal: AbortSignal.timeout(10_000),
      });
      expect(regRes.status).toBe(201);

      await new Promise((r) => setTimeout(r, 200));

      const res = await fetch(`${baseUrl}/mcp/dead-on-start`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 11,
          method: 'initialize',
          params: {
            protocolVersion: '2025-03-26',
            capabilities: {},
            clientInfo: { name: 'e2e', version: '1.0.0' },
          },
        }),
        signal: AbortSignal.timeout(10_000),
      });

      expect([502, 503]).toContain(res.status);
      const body = await res.json();
      expect(body.jsonrpc).toBe('2.0');
      expect(body.error).toBeDefined();
      expect(typeof body.error.message).toBe('string');

      await fetch(`${baseUrl}/api/registry/dead-on-start`, {
        method: 'DELETE',
        signal: AbortSignal.timeout(10_000),
      });
    },
    15_000
  );

  test(
    'cleans up cached transport after child exit so the next request restarts cleanly',
    async () => {
      const regRes = await fetch(`${baseUrl}/api/registry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'flaky',
          packageName: 'fake-flaky-mcp',
        }),
        signal: AbortSignal.timeout(10_000),
      });
      expect(regRes.status).toBe(201);

      const initPayload = JSON.stringify({
        jsonrpc: '2.0',
        id: 20,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'e2e', version: '1.0.0' },
        },
      });
      const headers = {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      };

      // First attempt crashes the child -> 502
      const firstRes = await fetch(`${baseUrl}/mcp/flaky`, {
        method: 'POST',
        headers,
        body: initPayload,
        signal: AbortSignal.timeout(10_000),
      });
      expect([502, 503]).toContain(firstRes.status);

      // Second attempt restarts child & creates fresh transport -> 200
      const secondRes = await fetch(`${baseUrl}/mcp/flaky`, {
        method: 'POST',
        headers,
        body: initPayload,
        signal: AbortSignal.timeout(10_000),
      });
      expect(secondRes.status).toBe(200);
      const secondBody = await parseMcpResponse(secondRes);
      expect(secondBody.result?.serverInfo?.name).toBe('fake-flaky-mcp');

      await fetch(`${baseUrl}/api/registry/flaky`, {
        method: 'DELETE',
        signal: AbortSignal.timeout(10_000),
      });
    },
    15_000
  );

  test(
    'times out instead of hanging forever when child never answers',
    async () => {
      const regRes = await fetch(`${baseUrl}/api/registry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'hanger',
          packageName: 'fake-hang-mcp',
        }),
        signal: AbortSignal.timeout(10_000),
      });
      expect(regRes.status).toBe(201);

      const res = await fetch(`${baseUrl}/mcp/hanger`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 30,
          method: 'initialize',
          params: {
            protocolVersion: '2025-03-26',
            capabilities: {},
            clientInfo: { name: 'e2e', version: '1.0.0' },
          },
        }),
        signal: AbortSignal.timeout(10_000),
      });

      expect([504, 502]).toContain(res.status);
      const body = await res.json();
      expect(body.jsonrpc).toBe('2.0');
      expect(body.error).toBeDefined();

      await fetch(`${baseUrl}/api/registry/hanger`, {
        method: 'DELETE',
        signal: AbortSignal.timeout(10_000),
      });
    },
    15_000
  );
});
