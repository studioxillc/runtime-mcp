import { describe, expect, test, afterEach } from 'bun:test';
import { PackageManager } from '../src/loader/PackageManager.js';
import { ProcessManager } from '../src/runtime/ProcessManager.js';
import fs from 'fs/promises';
import { join } from 'path';

describe('Loader and Runtime', () => {
  const pkgManager = new PackageManager(join(process.cwd(), '.test-mcp-packages'));

  afterEach(async () => {
    try {
      await pkgManager.cleanAll();
    } catch {}
  });

  test('PackageManager should install a package', async () => {
    // We can use a lightweight package for testing
    await pkgManager.install('is-even');
    const path = pkgManager.getPackagePath('is-even');
    
    const stats = await fs.stat(path);
    expect(stats.isDirectory()).toBe(true);
  });

  test('PackageManager should garbage collect stale packages', async () => {
    await pkgManager.install('is-odd');
    
    // Artificially change the last accessed time to be older than TTL (1 hour)
    const map = (pkgManager as any).lastAccessed as Map<string, number>;
    map.set('is-odd', Date.now() - (2 * 60 * 60 * 1000));
    
    await pkgManager.garbageCollect();
    
    const path = pkgManager.getPackagePath('is-odd');
    try {
      await fs.stat(path);
      throw new Error('Directory should have been deleted');
    } catch (err: any) {
      expect(err.code).toBe('ENOENT');
    }
  });

  test('PackageManager cleanAll should wipe directory', async () => {
    await pkgManager.install('is-odd');
    await pkgManager.cleanAll();
    
    try {
      await fs.stat((pkgManager as any).packageDir);
      throw new Error('Directory should have been deleted');
    } catch (err: any) {
      expect(err.code).toBe('ENOENT');
    }
  });

  // Not actually installing a real package in tests to avoid long downloads,
  // but ProcessManager is covered end-to-end in tests/e2e.test.ts.
});
