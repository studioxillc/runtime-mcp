# Task 3: Dynamic Loader & Thread/Process Manager

- **Priority**: 🥈 Core
- **Branch**: `epic/001/task-3-loader`
- **Depends on**: Task 2
- **Files touched**: `src/loader/PackageManager.ts`, `src/runtime/ProcessManager.ts`
- **Status**: [ ] not started

## Acceptance Criteria
- Ability to dynamically `npm install` a registered package into a localized `node_modules` cache.
- A `ProcessManager` that spawns the MCP server (either via child_process or worker_threads based on ADR).
- Captures stdio/stderr to pipe into our server's transport layer.

## Steps
- [ ] Implement `PackageManager.ts` to `npm install --no-save` the requested package dynamically.
- [ ] Implement `ProcessManager.ts` to start the package's entry point with the correct environment variables.
- [ ] Setup lifecycle events (on crash, restart, etc).
