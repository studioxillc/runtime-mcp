import { Router } from 'express';
import { sseProxy } from '../transport/sse.js';
import { ProcessManager } from '../runtime/ProcessManager.js';
import { PackageManager } from '../loader/PackageManager.js';
import { getConfig } from '../registry/index.js';

export const mcpRouter = Router();

// In a real app we'd share these instances cleanly
const pkgManager = new PackageManager();
const processManager = new ProcessManager();

// Just generate a simple sessionId per connection
function generateSessionId() {
  return Math.random().toString(36).substring(2, 15);
}

mcpRouter.get('/:package_name/sse', async (req, res) => {
  const packageName = req.params.package_name;
  const config = getConfig(packageName);
  
  if (!config) {
    res.status(404).send('Package config not found');
    return;
  }

  try {
    // 1. Install or get path
    await pkgManager.install(config.packageName);
    const pkgPath = pkgManager.getPackagePath(config.packageName);

    // 2. Start or get worker
    let worker = processManager.getWorker(config.id);
    if (!worker) {
      worker = await processManager.startPackage(config, pkgPath);
    }

    const sessionId = generateSessionId();
    sseProxy.handleSse(sessionId, worker, req, res);

  } catch (error) {
    console.error('Failed to start MCP server:', error);
    res.status(500).send('Internal Server Error');
  }
});

mcpRouter.post('/:package_name/message', async (req, res) => {
  const packageName = req.params.package_name;
  
  const worker = processManager.getWorker(packageName);
  if (!worker) {
    res.status(404).send('Worker not running');
    return;
  }

  await sseProxy.handleMessage(worker, req, res);
});
