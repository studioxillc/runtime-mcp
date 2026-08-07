# Task 4: HTTP Routing & SSE Transport Proxy

- **Priority**: 🥈 Core
- **Branch**: `epic/001/task-4-routing`
- **Depends on**: Task 3
- **Files touched**: `src/server.ts`, `src/routes/mcp.ts`, `src/transport/sse.ts`
- **Status**: [ ] not started

## Acceptance Criteria
- An HTTP Server (Express or Fastify).
- Exposes routes `/mcp/:package_name/message` and `/mcp/:package_name/sse`.
- Forwards HTTP/SSE requests to the `ProcessManager` which sends it to the spawned MCP server via its stdio/IPC.
- Responds back with the output from the MCP server.

## Steps
- [ ] Initialize Express or Fastify in `server.ts`.
- [ ] Create SSE transport integration in `sse.ts`.
- [ ] Create routing logic to map the `:package_name` to a running `ProcessManager` instance.
