import type { McpPackageConfig } from '../types/index.js';

const configs = new Map<string, McpPackageConfig>();

/**
 * Register a new MCP package configuration.
 * Throws if the ID already exists.
 */
export function register(config: McpPackageConfig): void {
  if (configs.has(config.id)) {
    throw new Error(`MCP package with ID '${config.id}' is already registered.`);
  }
  configs.set(config.id, config);
}

/**
 * Unregister an MCP package by its ID.
 * Returns true if it was removed, false if it didn't exist.
 */
export function unregister(id: string): boolean {
  return configs.delete(id);
}

/**
 * Retrieve a specific MCP package configuration by ID.
 */
export function getConfig(id: string): McpPackageConfig | undefined {
  return configs.get(id);
}

/**
 * List all registered MCP package configurations.
 */
export function listConfigs(): McpPackageConfig[] {
  return Array.from(configs.values());
}

/**
 * Clear all configurations (useful for testing).
 */
export function clearConfigs(): void {
  configs.clear();
}
