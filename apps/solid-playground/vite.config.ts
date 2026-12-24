/** Configure the Solid playground development and preview servers. */
import { defineConfig } from 'vite';
import solid from '@solidjs/vite-plugin';
import { tanstackRouter } from '@tanstack/router-plugin/vite';

export default defineConfig({
  plugins: [
    tanstackRouter({ target: 'solid', addExtensions: '.js', autoCodeSplitting: true }),
    solid(),
  ],
  server: { host: '127.0.0.1', port: 5174 },
  preview: { host: '127.0.0.1', port: 4174 },
});
