# ADR 001: Execution Environment for MCP Packages

## Status
Accepted

## Context
The MCP Registry Backend needs to dynamically load and run MCP servers packaged as npm modules. Because these servers are user-provided or external dependencies, they might contain blocking code, infinite loops, or crashes. If we run them in the main Node.js process, a single unstable MCP package could crash the entire registry or block the event loop, breaking all other connected MCP services.

We need a sandboxed or isolated execution mechanism. The primary native Node.js options are:
1. `worker_threads` (Worker Threads)
2. `child_process` (Child Processes)

## Decision
We will use **`worker_threads`** for executing dynamically loaded MCP packages, with a fallback to `child_process` for packages that specifically require OS-level isolation or execute native binaries heavily.

### Rationale
- **Resource Efficiency:** Worker threads share the same Node.js process memory space (though V8 isolates are separate), which requires less overhead than spawning a full OS process per MCP server.
- **Inter-process Communication (IPC):** Communication via `MessageChannel` in worker threads is extremely fast and allows passing complex objects or shared memory arrays if needed, reducing serialization overhead compared to `child_process` IPC.
- **Node.js Environment:** Worker threads provide a nearly complete Node.js environment, which is sufficient for most pure JavaScript/TypeScript MCP packages.

### Drawbacks & Mitigation
- **Native Modules:** Some native Node.js addons do not support worker threads. If a popular MCP server requires such addons, we will need to implement a fallback mechanism to use `child_process` (`fork`).
- **Complete Crash:** A catastrophic memory corruption (e.g., C++ level segfault) in a worker thread could bring down the whole process. Standard unhandled promise rejections or exceptions in a worker thread, however, are caught and only crash the worker, not the main thread.

## Consequences
- The Process Manager layer must abstract the transport to communicate over `postMessage`.
- We need to define a standard wrapper script that the worker thread executes, which will `require()` or `import()` the target MCP package and wire its Standard I/O or internal methods to the worker's message port.
