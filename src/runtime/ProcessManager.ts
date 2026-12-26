import { spawn, type ChildProcess } from 'child_process';
import { existsSync, readFileSync, realpathSync } from 'fs';
import { join, resolve } from 'path';
import type { McpPackageConfig } from '../types/index.js';

interface PackageJsonShape {
  name?: string;
  bin?: string | Record<string, string>;
  main?: string;
}

/**
 * Resolves the runnable JS entry point for an installed MCP npm package.
 * Priority: package.json "bin" (string or object; prefers matching package name, else first),
 * then "main", then "index.js". Follows symlinks (including node_modules/.bin symlinks).
 */
export function resolvePackageEntryPoint(packagePath: string, packageName?: string): string {
  const pkgJsonPath = join(packagePath, 'package.json');
  if (!existsSync(pkgJsonPath)) {
    throw new Error(`package.json not found in ${packagePath}`);
  }

  let pkg: PackageJsonShape;
  try {
    pkg = JSON.parse(readFileSync(pkgJsonPath, 'utf-8')) as PackageJsonShape;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to parse package.json in ${packagePath}: ${msg}`);
  }

  let candidate: string | undefined;
  let selectedBinKey: string | undefined;

  if (pkg.bin) {
    if (typeof pkg.bin === 'string') {
      candidate = pkg.bin;
    } else if (typeof pkg.bin === 'object' && pkg.bin !== null) {
      const binKeys = Object.keys(pkg.bin);
      if (binKeys.length > 0) {
        const effectiveName = typeof pkg.name === 'string' ? pkg.name : packageName;
        const unscopedName = effectiveName?.includes('/')
          ? effectiveName.split('/').pop()
          : effectiveName;

        if (effectiveName && pkg.bin[effectiveName]) {
          selectedBinKey = effectiveName;
        } else if (unscopedName && pkg.bin[unscopedName]) {
          selectedBinKey = unscopedName;
        } else {
          selectedBinKey = binKeys[0];
        }
        candidate = pkg.bin[selectedBinKey];
      }
    }
  }

  if (!candidate && typeof pkg.main === 'string' && pkg.main.trim().length > 0) {
    candidate = pkg.main;
  }

  if (!candidate) {
    candidate = 'index.js';
  }

  let entryPoint = resolve(packagePath, candidate);

  if (!existsSync(entryPoint) && selectedBinKey) {
    const binCandidates = [
      resolve(packagePath, '..', '.bin', selectedBinKey),
      resolve(packagePath, '..', '..', '.bin', selectedBinKey),
    ];
    for (const binPath of binCandidates) {
      if (existsSync(binPath)) {
        entryPoint = binPath;
        break;
      }
    }
  }

  if (!existsSync(entryPoint)) {
    throw new Error(`Entry point not found for package at ${packagePath}: ${entryPoint}`);
  }

  return realpathSync(entryPoint);
}

export class ProcessManager {
  private processes: Map<string, ChildProcess> = new Map();

  private isAlive(child: ChildProcess | undefined): child is ChildProcess {
    return Boolean(
      child &&
      child.exitCode === null &&
      child.signalCode === null &&
      !child.killed
    );
  }

  /**
   * Starts an MCP server in a dedicated Node child process.
   */
  async startPackage(config: McpPackageConfig, packagePath: string): Promise<ChildProcess> {
    const existing = this.processes.get(config.id);
    if (this.isAlive(existing)) {
      throw new Error(`Process for ${config.id} is already running.`);
    }
    if (existing) {
      this.processes.delete(config.id);
    }

    const entryPoint = resolvePackageEntryPoint(packagePath, config.packageName);
    const args = [entryPoint, ...(config.args ?? [])];

    const child = spawn('node', args, {
      env: {
        ...process.env,
        ...config.env,
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    this.processes.set(config.id, child);

    child.on('error', (err) => {
      console.error(`[Process ${config.id}] Error:`, err);
      if (this.processes.get(config.id) === child) {
        this.processes.delete(config.id);
      }
    });

    child.on('exit', (code, signal) => {
      console.log(`[Process ${config.id}] Exited with code ${code}, signal ${signal}`);
      if (this.processes.get(config.id) === child) {
        this.processes.delete(config.id);
      }
    });

    return child;
  }

  getProcess(id: string): ChildProcess | undefined {
    const child = this.processes.get(id);
    if (!this.isAlive(child)) {
      if (child) {
        this.processes.delete(id);
      }
      return undefined;
    }
    return child;
  }

  async stopPackage(id: string): Promise<void> {
    const child = this.processes.get(id);
    if (!child) {
      return;
    }
    this.processes.delete(id);

    if (child.exitCode !== null || child.signalCode !== null) {
      return;
    }

    await new Promise<void>((resolveStop) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(killTimer);
        resolveStop();
      };

      child.once('exit', done);
      child.once('error', done);

      const killTimer = setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) {
          try {
            child.kill('SIGKILL');
          } catch {
            // Ignore if already gone
          }
        }
        done();
      }, 2000);
      killTimer.unref();

      try {
        child.kill('SIGTERM');
      } catch {
        done();
      }
    });
  }

  async stopAll(): Promise<void> {
    const ids = Array.from(this.processes.keys());
    await Promise.all(ids.map((id) => this.stopPackage(id)));
  }
}
