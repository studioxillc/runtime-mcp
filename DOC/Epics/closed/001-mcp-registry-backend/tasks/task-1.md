# Task 1: Setup Project & Architecture Docs

- **Priority**: 🥇 Quick Win
- **Branch**: `epic/001/task-1-setup`
- **Depends on**: none
- **Files touched**: `package.json`, `tsconfig.json`, `CONTEXT.md`, `docs/adr/001-architecture.md`
- **Status**: [x] completed

## Acceptance Criteria
- Node.js + TypeScript project initialized with basic linting/formatting.
- `CONTEXT.md` created defining the system North Star.
- ADR for how we load and run modules (Worker Threads vs Child Processes) created.

## Steps
- [x] `npm init -y` and install `typescript`, `@types/node`, `ts-node`, `eslint`, `prettier`.
- [x] Create basic `tsconfig.json`.
- [x] Create `CONTEXT.md` to describe the runtime-mcp project.
- [x] Write ADR on worker_threads vs child_process for executing MCP packages dynamically.
