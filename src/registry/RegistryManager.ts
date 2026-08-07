import type { McpPackageConfig } from '../types/index.js';

export class RegistryManager {
  private configs: Map<string, McpPackageConfig>;

  constructor() {
    this.configs = new Map();
  }

  /**
   * Register a new MCP package configuration.
   * Throws if the ID already exists.
   */
  public register(config: McpPackageConfig): void {
    if (this.configs.has(config.id)) {
      throw new Error(`MCP package with ID '${config.id}' is already registered.`);
    }
    this.configs.set(config.id, config);
  }

  /**
   * Unregister an MCP package by its ID.
   * Returns true if it was removed, false if it didn't exist.
   */
  public unregister(id: string): boolean {
    return this.configs.delete(id);
  }

  /**
   * Retrieve a specific MCP package configuration by ID.
   */
  public getConfig(id: string): McpPackageConfig | undefined {
    return this.configs.get(id);
  }

  /**
   * List all registered MCP package configurations.
   */
  public listConfigs(): McpPackageConfig[] {
    return Array.from(this.configs.values());
  }
}
