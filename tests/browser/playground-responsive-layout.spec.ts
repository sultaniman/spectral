/** Verify the analysis workspace remains usable at narrow viewport widths. */

import { expect, test } from '@playwright/test';
import { openWorkspace } from './fixtures/playgrounds.js';

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} workspace responsive layout`, async ({ page }) => {
    const errors = await openWorkspace(page, framework);
    const canvas = page.locator('.spectral-spectrogram-canvas');
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect
      .poll(async () => {
        const plot = await page.locator('.spectrogram-host').boundingBox();
        const transport = await page.locator('.player-panel').boundingBox();
        return plot !== null && transport !== null && plot.y + plot.height <= transport.y;
      })
      .toBe(true);

    await page.setViewportSize({ width: 730, height: 900 });
    await expect
      .poll(async () => {
        const transport = await page.locator('.player-transport').boundingBox();
        const settings = await page.locator('.player-settings').boundingBox();
        return (
          transport !== null &&
          settings !== null &&
          Math.abs(transport.y - settings.y) <= 1
        );
      })
      .toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(canvas).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
  });
}
