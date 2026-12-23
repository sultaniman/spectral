/** Build the Solid adapter as a browser ESM library with framework dependencies external. */
import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';
export default defineConfig({
  plugins: [solid()],
  build: {
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'index' },
    rollupOptions: {
      external: (id) =>
        id === 'solid-js' ||
        id.startsWith('solid-js/') ||
        id.startsWith('@spectral/') ||
        id === '@ark-ui/solid' ||
        id.startsWith('@ark-ui/solid/'),
    },
  },
});
