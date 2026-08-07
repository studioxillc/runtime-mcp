import { workerData } from 'worker_threads';
import { createRequire } from 'module';
import { pathToFileURL } from 'url';
import fs from 'fs';
import path from 'path';

const require = createRequire(import.meta.url);

async function run() {
  const { packagePath, args } = workerData;
  
  if (args && args.length > 0) {
    process.argv = [process.argv[0], process.argv[1], ...args];
  }

  // Look for package.json to find the bin script or main entry
  const pkgJsonPath = path.join(packagePath, 'package.json');
  if (fs.existsSync(pkgJsonPath)) {
    const pkg = require(pkgJsonPath);
    let entryPoint;
    
    // Check 'bin' field first (standard for MCP packages)
    if (pkg.bin) {
      if (typeof pkg.bin === 'string') {
        entryPoint = path.join(packagePath, pkg.bin);
      } else {
        const binKeys = Object.keys(pkg.bin);
        if (binKeys.length > 0) {
          entryPoint = path.join(packagePath, pkg.bin[binKeys[0]]);
        }
      }
    } else if (pkg.main) {
      entryPoint = path.join(packagePath, pkg.main);
    } else {
      entryPoint = path.join(packagePath, 'index.js');
    }

    if (entryPoint && fs.existsSync(entryPoint)) {
      // Import the entry point. We use dynamic import for ESM compatibility.
      await import(pathToFileURL(entryPoint).href);
    } else {
      console.error(`[Worker] Entry point not found for ${packagePath}`);
      process.exit(1);
    }
  } else {
    console.error(`[Worker] package.json not found in ${packagePath}`);
    process.exit(1);
  }
}

run().catch(err => {
  console.error('[Worker] Fatal error:', err);
  process.exit(1);
});
