import { Router } from 'express';
import {
  streamableProxy,
  sendJsonRpcError,
  extractRequestId,
} from '../transport/streamable.js';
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

    // 2. Start or get child process
    let child = processManager.getProcess(config.id);
    if (!child) {
      streamableProxy.removeTransport(config.id);
      child = await processManager.startPackage(config, pkgPath);
    }

    // 3. Handle the HTTP request over Streamable HTTP transport
    await streamableProxy.handleRequest(config.id, child, req, res, req.body);
  } catch (error) {
    console.error('Failed to handle MCP request:', error);
    const msg = error instanceof Error ? error.message : 'Failed to communicate with MCP server';
    sendJsonRpcError(res, 502, msg, extractRequestId(req.body));
  }
});
