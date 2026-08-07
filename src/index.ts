import express from 'express';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import cors from 'cors';
import { registryRouter } from './routes/registry.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

import { mcpRouter } from './routes/mcp.js';

// API Routes
app.use('/api/registry', registryRouter);
app.use('/mcp', mcpRouter);

// Serve static files for the Web UI
const publicDir = join(__dirname, '../public');
app.use(express.static(publicDir));

export const main = () => {
  app.listen(PORT, () => {
    console.log(`MCP Registry Backend starting...`);
    console.log(`Server listening on http://localhost:${PORT}`);
    console.log(`Web UI available at http://localhost:${PORT}`);
  });
};

import { resolve } from 'path';
import { processManager, pkgManager } from './runtime/index.js';

if (process.argv[1] && resolve(process.argv[1]) === resolve(__filename)) {
  main();

  // Handle graceful shutdown
  const shutdown = async (signal: string) => {
    console.log(`\nReceived ${signal}. Shutting down cleanly...`);
    try {
      await processManager.stopAll();
      await pkgManager.cleanAll();
      process.exit(0);
    } catch (err) {
      console.error('Error during shutdown:', err);
      process.exit(1);
    }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}
