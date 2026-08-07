import { Router } from 'express';
import { register, unregister, listConfigs, getConfig } from '../registry/index.js';
import type { McpPackageConfig } from '../types/index.js';

export const registryRouter = Router();

// GET /api/registry - List all registered configs
registryRouter.get('/', (req, res) => {
  res.json(listConfigs());
});

// GET /api/registry/:id - Get a specific config
registryRouter.get('/:id', (req, res) => {
  const config = getConfig(req.params.id);
  if (!config) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  res.json(config);
});

// POST /api/registry - Register a new config
registryRouter.post('/', (req, res) => {
  try {
    const config = req.body as McpPackageConfig;
    if (!config.id || !config.packageName) {
      res.status(400).json({ error: 'Missing required fields: id, packageName' });
      return;
    }
    
    register(config);
    res.status(201).json({ message: 'Registered successfully', config });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    res.status(409).json({ error: msg });
  }
});

// DELETE /api/registry/:id - Unregister a config
registryRouter.delete('/:id', (req, res) => {
  const success = unregister(req.params.id);
  if (success) {
    res.json({ message: 'Unregistered successfully' });
  } else {
    res.status(404).json({ error: 'Not found' });
  }
});
