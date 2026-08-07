import { expect, test, describe, beforeAll, afterAll, beforeEach } from 'bun:test';
import { app } from '../src/index.js';
import { clearConfigs, getConfig } from '../src/registry/index.js';

describe('Registry API', () => {
  let server: any;
  let PORT = 0;

  beforeAll(async () => {
    // Start server on a dynamic port for testing
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        PORT = server.address().port;
        resolve();
      });
    });
  });

  afterAll(() => {
    server.close();
  });

  beforeEach(() => {
    clearConfigs();
    
    // Mock PackageManager and ProcessManager to avoid real installs and spawns in tests
    const { pkgManager, processManager } = require('../src/runtime/index.js');
    pkgManager.install = async () => {};
    pkgManager.getPackagePath = () => '/tmp/mock-path';
    processManager.startPackage = async () => ({});
    processManager.stopPackage = async () => {};
  });

  test('POST /api/registry should register a new package', async () => {
    const res = await fetch(`http://localhost:${PORT}/api/registry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'test-1',
        packageName: '@test/1'
      })
    });

    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.message).toBe('Registered and started successfully');

    // Verify it was added
    expect(getConfig('test-1')).toBeDefined();
  });

  test('GET /api/registry should return list of configs', async () => {
    // Insert dummy data
    await fetch(`http://localhost:${PORT}/api/registry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'test-2', packageName: '@test/2' })
    });

    const res = await fetch(`http://localhost:${PORT}/api/registry`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveLength(1);
    expect(data[0].id).toBe('test-2');
  });

  test('DELETE /api/registry/:id should remove a package', async () => {
    await fetch(`http://localhost:${PORT}/api/registry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'test-3', packageName: '@test/3' })
    });

    expect(getConfig('test-3')).toBeDefined();

    const res = await fetch(`http://localhost:${PORT}/api/registry/test-3`, {
      method: 'DELETE'
    });
    
    expect(res.status).toBe(200);
    expect(getConfig('test-3')).toBeUndefined();
  });
});
