import { Router } from 'express';
import { streamableProxy } from '../transport/streamable.js';
import { processManager, pkgManager } from '../runtime/index.js';
import { getConfig } from '../registry/index.js';

export const mcpRouter = Router();

mcpRouter.all('/:package_name', async (req, res) => {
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

    // 3. Get or create Streamable HTTP transport
    const transport = streamableProxy.getTransport(config.id, worker);
    
    // 4. Handle the HTTP request
    await transport.handleRequest(req, res, req.body);

  } catch (error) {
    console.error('Failed to handle MCP request:', error);
    res.status(500).send('Internal Server Error');
  }
});
