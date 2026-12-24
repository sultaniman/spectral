/** Configure the React playground development and preview servers. */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { tanstackRouter } from '@tanstack/router-plugin/vite';

export default defineConfig({
  // The route generator runs before React transforms the route files.
  plugins: [tanstackRouter({ target: 'react', addExtensions: '.js' }), react()],
  server: { host: '127.0.0.1', port: 5173 },
  preview: { host: '127.0.0.1', port: 4173 },
});
