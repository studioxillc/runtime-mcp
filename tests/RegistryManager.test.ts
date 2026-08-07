import { expect, test, describe, beforeEach } from 'bun:test';
import { RegistryManager } from '../src/registry/RegistryManager.js';
import type { McpPackageConfig } from '../src/types/index.js';

describe('RegistryManager', () => {
  let registry: RegistryManager;

  beforeEach(() => {
    registry = new RegistryManager();
  });

  test('should register and retrieve a configuration', () => {
    const config: McpPackageConfig = {
      id: 'test-pkg',
      packageName: '@test/mcp-server',
      env: { API_KEY: '123' },
    };

    registry.register(config);
    
    const retrieved = registry.getConfig('test-pkg');
    expect(retrieved).toBeDefined();
    expect(retrieved?.packageName).toBe('@test/mcp-server');
    expect(retrieved?.env?.API_KEY).toBe('123');
  });

  test('should throw when registering a duplicate ID', () => {
    const config: McpPackageConfig = {
      id: 'duplicate-pkg',
      packageName: 'pkg-1',
    };

    registry.register(config);

    expect(() => {
      registry.register(config);
    }).toThrow("MCP package with ID 'duplicate-pkg' is already registered.");
  });

  test('should unregister a configuration', () => {
    const config: McpPackageConfig = {
      id: 'remove-pkg',
      packageName: 'pkg-2',
    };

    registry.register(config);
    expect(registry.getConfig('remove-pkg')).toBeDefined();

    const result = registry.unregister('remove-pkg');
    expect(result).toBeTrue();
    expect(registry.getConfig('remove-pkg')).toBeUndefined();
  });

  test('should list all configurations', () => {
    registry.register({ id: 'pkg1', packageName: 'p1' });
    registry.register({ id: 'pkg2', packageName: 'p2' });

    const list = registry.listConfigs();
    expect(list).toHaveLength(2);
    expect(list.map(c => c.id)).toContain('pkg1');
    expect(list.map(c => c.id)).toContain('pkg2');
  });
});
