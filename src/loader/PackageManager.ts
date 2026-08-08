import { execFile } from 'child_process';
import { promisify } from 'util';
import { join } from 'path';
import fs from 'fs/promises';

const execFileAsync = promisify(execFile);

export class PackageManager {
  private packageDir: string;
  private lastAccessed: Map<string, number> = new Map();
  private gcInterval: ReturnType<typeof setInterval>;
  
  // 1 hour in milliseconds
  private readonly TTL_MS = 60 * 60 * 1000; 

  constructor(packageDir: string = join(process.cwd(), '.mcp-packages')) {
    this.packageDir = packageDir;
    
    // Run Garbage Collection every 10 minutes
    this.gcInterval = setInterval(() => this.garbageCollect(), 10 * 60 * 1000);
    // Unref the interval so it doesn't prevent Node from exiting
    this.gcInterval.unref();
  }

  /**
   * Initializes the package directory.
   */
  async init(): Promise<void> {
    await fs.mkdir(this.packageDir, { recursive: true });
    // Write an empty package.json if it doesn't exist so npm doesn't traverse up
    const pkgJsonPath = join(this.packageDir, 'package.json');
    try {
      await fs.access(pkgJsonPath);
    } catch {
      await fs.writeFile(pkgJsonPath, JSON.stringify({ name: "mcp-dynamic-packages", version: "1.0.0" }, null, 2));
    }
  }

  /**
   * Installs an npm package dynamically.
   * @param packageName The name of the package to install.
   */
  async install(packageName: string): Promise<void> {
    await this.init();

    // Validate package name to prevent command injection
    const validPkgName = /^(@[a-z0-9\-~][a-z0-9\-._~]*\/)?[a-z0-9\-~][a-z0-9\-._~]*$/;
    if (!validPkgName.test(packageName)) {
      throw new Error(`Invalid package name: ${packageName}`);
    }
    
    // Update access time
    this.lastAccessed.set(packageName, Date.now());
    
    // Check if it's already installed to avoid slow repeated npm installs
    try {
      await fs.access(this.getPackagePath(packageName));
      console.log(`Package ${packageName} is already installed, skipping.`);
      return;
    } catch {
      // Doesn't exist, proceed to install
    }

    console.log(`Installing package ${packageName} in ${this.packageDir}...`);
    // Use execFile to avoid shell interpretation (safer than exec)
    const { stdout, stderr } = await execFileAsync('npm', ['install', packageName, '--no-save'], {
      cwd: this.packageDir
    });
    
    if (stderr && !stderr.includes('npm WARN')) {
      console.warn(`npm install stderr for ${packageName}:`, stderr);
    }
    console.log(`Successfully installed ${packageName}`);
  }

  /**
   * Returns the path to the installed package's main entry point or directory.
   */
  getPackagePath(packageName: string): string {
    return join(this.packageDir, 'node_modules', packageName);
  }
  
  /**
   * Evicts packages that haven't been accessed within the TTL.
   */
  async garbageCollect(): Promise<void> {
    const now = Date.now();
    for (const [pkgName, lastAccessTime] of this.lastAccessed.entries()) {
      if (now - lastAccessTime > this.TTL_MS) {
        console.log(`[Cache Manager] Evicting stale package: ${pkgName}`);
        try {
          const path = this.getPackagePath(pkgName);
          await fs.rm(path, { recursive: true, force: true });
          this.lastAccessed.delete(pkgName);
          
          // Also try to remove it from package.json and package-lock.json if needed
          // Since we use --no-save, npm install might not have modified package.json
        } catch (error) {
          console.error(`[Cache Manager] Failed to evict package ${pkgName}:`, error);
        }
      }
    }
  }

  /**
   * Cleans up all cached packages and wipes the directory.
   */
  async cleanAll(): Promise<void> {
    console.log(`[Cache Manager] Wiping package cache at ${this.packageDir}...`);
    clearInterval(this.gcInterval);
    try {
      await fs.rm(this.packageDir, { recursive: true, force: true });
      this.lastAccessed.clear();
      console.log(`[Cache Manager] Cache wiped successfully.`);
    } catch (error) {
      console.error(`[Cache Manager] Failed to wipe cache:`, error);
    }
  }
}
