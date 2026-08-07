export interface McpPackageConfig {
  /**
   * The unique ID or path parameter for routing.
   * e.g., 'filesystem' -> /mcp/filesystem/message
   */
  id: string;
  
  /**
   * The NPM package name of the MCP server.
   * e.g., '@modelcontextprotocol/server-filesystem'
   */
  packageName: string;
  
  /**
   * Environment variables specific to this MCP server package.
   */
  env?: Record<string, string>;
  
  /**
   * Command line arguments or additional configuration passed to the MCP server.
   */
  args?: string[];
}
