/** Configure workspace unit and numerical tests against package source entry points. */

import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@spectral/annotations': fileURLToPath(
        new URL('./packages/annotations/src/index.ts', import.meta.url),
      ),
      '@spectral/audio-file': fileURLToPath(
        new URL('./packages/audio-file/src/index.ts', import.meta.url),
      ),
      '@spectral/controller': fileURLToPath(
        new URL('./packages/controller/src/index.ts', import.meta.url),
      ),
      '@spectral/core': fileURLToPath(
        new URL('./packages/core/src/index.ts', import.meta.url),
      ),
      '@spectral/visualization': fileURLToPath(
        new URL('./packages/visualization/src/index.ts', import.meta.url),
      ),
      '@spectral/render-canvas': fileURLToPath(
        new URL('./packages/render-canvas/src/index.ts', import.meta.url),
      ),
      '@spectral/render-svg': fileURLToPath(
        new URL('./packages/render-svg/src/index.ts', import.meta.url),
      ),
      '@spectral/player': fileURLToPath(
        new URL('./packages/player/src/index.ts', import.meta.url),
      ),
      '@spectral/workers': fileURLToPath(
        new URL('./packages/workers/src/index.ts', import.meta.url),
      ),
    },
  },
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
  },
});
