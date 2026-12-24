/** Build browser fixtures using the framework and Vite dependencies installed in each playground. */

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

/** The subset of the Vite plugin API used by browser fixtures. */
export interface FixturePlugin {
  name: string;
  enforce?: 'pre' | 'post';
  resolveId(
    this: {
      resolve(
        id: string,
        importer: string,
        options: Record<string, unknown>,
      ): Promise<unknown>;
    },
    id: string,
    importer: string | undefined,
    options: Record<string, unknown>,
  ): Promise<unknown>;
  load(id: string): string | undefined;
}

interface FixtureBuild {
  (options: {
    configFile: false;
    root: string;
    logLevel: 'silent';
    define: Record<string, string>;
    plugins: object[];
    build: {
      write: false;
      minify: false;
      rollupOptions: {
        input: string;
        preserveEntrySignatures: 'strict';
        output: { format: 'es' };
      };
    };
  }): Promise<FixtureBuildResult | FixtureBuildResult[]>;
}

interface FixtureBuildResult {
  output: {
    type: string;
    fileName: string;
    isEntry?: boolean;
    code?: string;
    source?: string | Uint8Array;
  }[];
}

const solidApp = fileURLToPath(
  new URL('../../../apps/solid-playground/package.json', import.meta.url),
);
const requireFromSolid = createRequire(solidApp);

// Resolve the existing app dependencies through their workspace installation.
const vite = (await import(requireFromSolid.resolve('vite'))) as { build: FixtureBuild };
const solid = (await import(requireFromSolid.resolve('@solidjs/vite-plugin'))) as {
  default(options: { include: RegExp; refresh: false }): object[];
};

/** Build a browser fixture without writing a bundle to disk. */
export const buildFixture = vite.build;
/** Create the Solid transform for selected fixture modules. */
export const solidFixturePlugin = solid.default;
