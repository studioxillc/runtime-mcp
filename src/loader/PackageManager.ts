import { exec } from 'child_process';
import { promisify } from 'util';
import { join } from 'path';
import fs from 'fs/promises';

const execAsync = promisify(exec);

export class PackageManager {
  private packageDir: string;

  constructor(packageDir: string = join(process.cwd(), '.mcp-packages')) {
    this.packageDir = packageDir;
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
    
    // Check if it's already installed to avoid slow repeated npm installs
    try {
      await fs.access(this.getPackagePath(packageName));
      console.log(`Package ${packageName} is already installed, skipping.`);
      return;
    } catch {
      // Doesn't exist, proceed to install
    }

    console.log(`Installing package ${packageName} in ${this.packageDir}...`);
    // Use npm install to get the package
    const { stdout, stderr } = await execAsync(`npm install ${packageName} --no-save`, {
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
}
