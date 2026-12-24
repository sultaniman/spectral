/** Build the Solid adapter as a browser ESM library with framework dependencies external. */
import { defineConfig } from 'vite';
import solid from '@solidjs/vite-plugin';
export default defineConfig({
  plugins: [solid()],
  build: {
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'index' },
    rollupOptions: {
      external: (id) =>
        id === 'solid-js' ||
        id.startsWith('solid-js/') ||
        id === '@solidjs/web' ||
        id.startsWith('@solidjs/web/') ||
        id.startsWith('@spectrals/'),
    },
  },
});
