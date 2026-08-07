# Epic: MCP Registry Backend

## Goal
Develop a Node.js backend that acts as a registry for Model Context Protocol (MCP) servers, allowing dynamic registration, loading, and routing of MCP npm packages via isolated threads/processes.

## Context
Currently, MCP servers are typically run individually. This project aims to create a central registry/runtime that can load multiple MCP servers dynamically from npm packages, pass configuration to them, and expose them as sub-routes over a unified HTTP/SSE interface.

## Constraints
- Must be written in TypeScript/Node.js.
- Dynamically loaded packages must run isolated (e.g., worker_threads or child processes) to prevent blocking the main server.
- Must handle sub-routing for each MCP package (e.g., `/mcp/:package_name/message`).
- Configurations per package must be dynamically loadable.

## Architectural Impact
This introduces a new system from scratch. `CONTEXT.md` and ADRs for the Process Manager and Routing architecture need to be established.

## Execution Flow
```mermaid
graph TD
    T1[Task 1: Setup Project & Arch Docs] --> T2[Task 2: Registry Service]
    T2 --> T3[Task 3: Dynamic Loader & Process Manager]
    T3 --> T4[Task 4: HTTP Routing & SSE Transport]
    T4 --> T5[Task 5: Basic API for Registration]
```

## Tasks Index

| Task | Priority | Status | Description |
|------|----------|--------|-------------|
| [Task 1](tasks/task-1.md) | 🥇 | [x] | Setup Project & Architecture Docs |
| [Task 2](tasks/task-2.md) | 🥇 | [ ] | Registry Service (Config Management) |
| [Task 3](tasks/task-3.md) | 🥈 | [ ] | Dynamic Loader & Thread/Process Manager |
| [Task 4](tasks/task-4.md) | 🥈 | [ ] | HTTP Routing & SSE Transport Proxy |
| [Task 5](tasks/task-5.md) | 🥉 | [ ] | Registration API endpoints |
