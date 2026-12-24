/** Builds browser entry points for the worker client and worker runtime. */

import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { index: 'src/index.ts', worker: 'src/worker.ts' },
  format: ['esm'],
  platform: 'browser',
  target: 'es2022',
  splitting: false,
  noExternal: ['@spectrals/core'],
  dts: true,
  clean: true,
});
