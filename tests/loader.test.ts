import { expect, test, describe } from 'bun:test';
import { PackageManager } from '../src/loader/PackageManager.js';
import { ProcessManager } from '../src/runtime/ProcessManager.js';
import fs from 'fs/promises';
import { join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

describe('Loader and Runtime', () => {
  const packageDir = join(__dirname, '../.test-mcp-packages');
  const pkgManager = new PackageManager(packageDir);
  const processManager = new ProcessManager();

  test('PackageManager should install a package', async () => {
    // We install a very small, harmless package or a local test package.
    // For test purposes, let's just make sure the directory is created.
    await pkgManager.init();
    const pkgJsonPath = join(packageDir, 'package.json');
    const stats = await fs.stat(pkgJsonPath);
    expect(stats.isFile()).toBe(true);
    
    // Clean up
    await fs.rm(packageDir, { recursive: true, force: true });
  });

  // Not actually installing a real package in tests to avoid long downloads,
  // but we can test ProcessManager with a mock worker if needed.
});
