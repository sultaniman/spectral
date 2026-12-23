/** Configure the Chromium browser regression suite for the built Spectral applications and packages. */

import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  use: { browserName: 'chromium' },
});
