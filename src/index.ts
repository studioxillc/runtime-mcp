import express from 'express';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { registryRouter } from './routes/registry.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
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

if (process.argv[1] === __filename) {
  main();
}
