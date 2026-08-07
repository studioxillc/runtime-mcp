import { expect, test, describe, beforeEach } from 'bun:test';
import { register, unregister, getConfig, listConfigs, clearConfigs } from '../src/registry/index.js';
import type { McpPackageConfig } from '../src/types/index.js';

describe('registry', () => {
  beforeEach(() => {
    clearConfigs();
  });

  test('should register and retrieve a configuration', () => {
    const config: McpPackageConfig = {
      id: 'test-pkg',
      packageName: '@test/mcp-server',
      env: { API_KEY: '123' },
    };

    register(config);
    
    const retrieved = getConfig('test-pkg');
    expect(retrieved).toBeDefined();
    expect(retrieved?.packageName).toBe('@test/mcp-server');
    expect(retrieved?.env?.API_KEY).toBe('123');
  });

  test('should throw when registering a duplicate ID', () => {
    const config: McpPackageConfig = {
      id: 'duplicate-pkg',
      packageName: 'pkg-1',
    };

    register(config);

    expect(() => {
      register(config);
    }).toThrow("MCP package with ID 'duplicate-pkg' is already registered.");
  });

  test('should unregister a configuration', () => {
    const config: McpPackageConfig = {
      id: 'remove-pkg',
      packageName: 'pkg-2',
    };

    register(config);
    expect(getConfig('remove-pkg')).toBeDefined();

    const result = unregister('remove-pkg');
    expect(result).toBeTrue();
    expect(getConfig('remove-pkg')).toBeUndefined();
  });

  test('should list all configurations', () => {
    register({ id: 'pkg1', packageName: 'p1' });
    register({ id: 'pkg2', packageName: 'p2' });

    const list = listConfigs();
    expect(list).toHaveLength(2);
    expect(list.map(c => c.id)).toContain('pkg1');
    expect(list.map(c => c.id)).toContain('pkg2');
  });
});
