# @thestudioxi/runtime-mcp

`@thestudioxi/runtime-mcp` is an MCP registry that loads [Model Context Protocol](https://modelcontextprotocol.io) servers at runtime. You register an npm package that implements an MCP server, and the registry installs it, starts it in its own child process, and exposes it over Streamable HTTP. Clients talk to each registered server through one HTTP service instead of managing a separate stdio process for every MCP server.

## Features

- **Runtime registration.** Register an npm MCP server through the HTTP API or the web UI. The registry installs the package with `npm` and starts it right away.
- **Isolated child processes.** Each registered server runs in its own Node child process over stdio (newline-delimited JSON-RPC), so one server crashing does not take down the registry.
- **Streamable HTTP routing.** Each registered server is reachable at `/mcp/<id>`, proxied with the official MCP SDK's Streamable HTTP transport.
- **Per-server configuration.** Pass environment variables and command-line arguments when you register a package.
- **Web UI.** A small browser UI at `/` lists registered servers and lets you add or remove them.
- **Package cache.** Installed packages are cached under `.mcp-packages/`. Packages unused for an hour are removed, and the cache is cleared on shutdown.

The registry is kept in memory. Registrations do not survive a restart.

## Quickstart

Requires [Bun](https://bun.sh), Node.js, and npm.

```bash
git clone https://github.com/studioxillc/runtime-mcp.git
cd runtime-mcp
bun install
bun run build
bun run start
```

The server listens on `http://localhost:3000` by default. Set `PORT` to use a different port. Open `http://localhost:3000` for the web UI.

## Usage

Register an MCP server package. `id` is the route name, and `packageName` is the npm package to load:

```bash
curl -sS -X POST http://localhost:3000/api/registry \
  -H "Content-Type: application/json" \
  -d '{"id":"everything","packageName":"@modelcontextprotocol/server-everything"}'
```

Optional fields:

- `env`: object of environment variables for that server, for example `{"LOG_LEVEL":"debug"}`
- `args`: array of command-line arguments passed to the server

Connect an MCP client that supports Streamable HTTP to:

```
http://localhost:3000/mcp/everything
```

List, inspect, and remove registrations:

```bash
curl -sS http://localhost:3000/api/registry
curl -sS http://localhost:3000/api/registry/everything
curl -sS -X DELETE http://localhost:3000/api/registry/everything
```

Deleting a registration stops its child process.

## Development

```bash
bun run typecheck
bun run build
bun test
```

## License

[MIT](LICENSE) © 2026 Studio XI LLC
