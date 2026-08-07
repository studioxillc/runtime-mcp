# System Context: MCP Registry Backend

## North Star
The Model Context Protocol (MCP) Registry Backend is a centralized runtime and routing layer designed to dynamically host, manage, and expose multiple MCP servers as a single, cohesive service. By running npm packages that implement MCP servers in isolated environments (such as worker threads or child processes), this system removes the burden of running standalone servers for every individual MCP tool.

## Key Goals
1. **Dynamic Registration:** Allow new MCP packages to be registered and loaded dynamically.
2. **Isolation & Safety:** Execute each MCP package in a sandboxed or separate process/thread to avoid bringing down the registry if a single tool crashes.
3. **Unified Routing:** Expose a single HTTP/SSE endpoint namespace where different MCP servers are mapped to sub-routes (e.g., `/mcp/:package_name/message`).
4. **Configuration Management:** Serve as the authority for passing environment variables or configuration JSON to the dynamically loaded servers.

## Core Concepts
- **Registry:** The main service managing metadata, configuration, and routing.
- **Process Manager:** The component responsible for spinning up, monitoring, and shutting down instances of the MCP servers.
- **Transport Proxy:** Handles forwarding HTTP requests or SSE streams from the client to the respective underlying MCP server process.
