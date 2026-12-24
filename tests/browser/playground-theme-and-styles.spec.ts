/** Verify theme switching and scoped public style overrides. */

import { expect, test } from '@playwright/test';
import { openWorkspace } from './fixtures/playgrounds.js';

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} workspace theme and styles`, async ({ page }) => {
    const errors = await openWorkspace(page, framework);
    const root = page.locator('html');
    const theme = page.getByRole('combobox', { name: 'Theme', exact: true });
    const playButton = page.getByRole('button', { name: 'Play', exact: true });
    await expect(theme).toHaveValue('dark');
    const darkBackground = await root.evaluate(
      (element) => getComputedStyle(element).backgroundColor,
    );
    const darkButton = await playButton.evaluate(
      (element) => getComputedStyle(element).backgroundColor,
    );

    await theme.selectOption('light');
    await expect(root).not.toHaveCSS('background-color', darkBackground);
    await expect(playButton).not.toHaveCSS('background-color', darkButton);
    await theme.selectOption('dark');
    await expect(root).toHaveCSS('background-color', darkBackground);
    await expect(playButton).toHaveCSS('background-color', darkButton);

    const playerPanel = page.locator('.player-panel');
    await playerPanel.evaluate((element) => {
      element.style.setProperty('--spectral-radius', '5px');
      element.style.setProperty('--spectral-slider-thumb-radius', '9px');
    });
    await expect(playButton).toHaveCSS('border-radius', '5px');
    await expect(page.getByRole('checkbox', { name: 'Loop', exact: true })).toHaveCSS(
      'border-radius',
      '5px',
    );
    await expect(playerPanel.locator('[data-spectral-part="track"]').first()).toHaveCSS(
      'border-radius',
      '5px',
    );
    await expect(playerPanel.locator('[data-spectral-part="thumb"]').first()).toHaveCSS(
      'border-radius',
      '9px',
    );
    await expect(
      page.getByRole('button', { name: 'Zoom in', exact: true }),
    ).not.toHaveCSS('border-radius', '5px');
    const waveformHost = page.locator('.waveform-host').first();
    await waveformHost.evaluate((element) =>
      element.style.setProperty('--spectral-waveform-bar-radius', '2px'),
    );
    await expect(waveformHost.locator('[data-spectral-part="bar"]').first()).toHaveCSS(
      'rx',
      '2px',
    );

    await playButton.evaluate((element) =>
      element.style.setProperty('--spectral-icon-size', '18px'),
    );
    await expect(playButton.locator('[data-spectral-part="icon"]')).toHaveCSS(
      'width',
      '18px',
    );
    expect(errors).toEqual([]);
  });
}
