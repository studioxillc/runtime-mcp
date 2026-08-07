import { Worker } from 'worker_threads';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import type { McpPackageConfig } from '../types/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export class ProcessManager {
  private workers: Map<string, Worker> = new Map();

  /**
   * Starts an MCP server in a worker thread.
   */
  async startPackage(config: McpPackageConfig, packagePath: string): Promise<Worker> {
    if (this.workers.has(config.id)) {
      throw new Error(`Worker for ${config.id} is already running.`);
    }

    // We use a generic worker wrapper to load the package
    const isCompiled = __filename.endsWith('.js');
    const wrapperPath = isCompiled
      ? join(__dirname, 'runtime', 'worker-wrapper.js')
      : join(__dirname, 'worker-wrapper.ts');

    const worker = new Worker(wrapperPath, {
      workerData: {
        packagePath,
        args: config.args || []
      },
      env: {
        ...process.env,
        ...config.env
      },
      stdin: true,
      stdout: true,
      stderr: true
    });

    this.workers.set(config.id, worker);

    worker.on('error', (err) => {
      console.error(`[Worker ${config.id}] Error:`, err);
      this.workers.delete(config.id);
    });

    worker.on('exit', (code) => {
      console.log(`[Worker ${config.id}] Exited with code ${code}`);
      this.workers.delete(config.id);
    });

    return worker;
  }

  getWorker(id: string): Worker | undefined {
    return this.workers.get(id);
  }

  async stopPackage(id: string): Promise<void> {
    const worker = this.workers.get(id);
    if (worker) {
      await worker.terminate();
      this.workers.delete(id);
    }
  }

  async stopAll(): Promise<void> {
    for (const id of this.workers.keys()) {
      await this.stopPackage(id);
    }
  }
}
