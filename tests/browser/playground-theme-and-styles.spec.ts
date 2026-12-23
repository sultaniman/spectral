/** Verify light and dark themes, shared control geometry, and scoped style-variable overrides. */

import { expect, test } from '@playwright/test';
import { openWorkspace } from './fixtures/playgrounds.js';

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} workspace theme and styles`, async ({ page }) => {
    const errors = await openWorkspace(page, framework);
    const root = page.locator('html');
    const theme = page.getByRole('combobox', { name: 'Theme', exact: true });
    const playButton = page.getByRole('button', { name: 'Play', exact: true });
    const colorMap = page.getByRole('combobox', { name: 'Palette' });
    const squareParts = page.locator(
      'button, select, input[type="checkbox"], .file-picker, .timeline-panel, .plot-host, .spectrum-chart, .view-tabs, .recording-icon, .brand-mark i, .analysis-indicator i, .color-legend i, [data-spectral-part="track"], [data-spectral-part="thumb"]',
    );
    const defaultBar = page
      .locator('.spectral-waveform-svg [data-spectral-part="bar"]')
      .first();
    const expectSquareTheme = async () => {
      await expect
        .poll(() =>
          squareParts.evaluateAll((elements) => [
            ...new Set(elements.map((element) => getComputedStyle(element).borderRadius)),
          ]),
        )
        .toEqual(['0px']);
      await expect(defaultBar).toHaveCSS('rx', '0px');
    };
    const iconButtons = page.locator('button[data-spectral-icon-only]');
    const iconGeometry = () =>
      iconButtons.evaluateAll((elements) =>
        elements.map((element) => {
          const button = element.getBoundingClientRect();
          const icon = element
            .querySelector('[data-spectral-part="icon"]')!
            .getBoundingClientRect();
          return [
            button.width,
            button.height,
            icon.width,
            icon.height,
            Math.round((icon.left + icon.right - button.left - button.right) / 2),
            Math.round((icon.top + icon.bottom - button.top - button.bottom) / 2),
          ];
        }),
      );
    const expectUniformIcons = async () => {
      const geometry = await iconGeometry();
      expect(geometry.length).toBeGreaterThanOrEqual(7);
      expect(geometry).toEqual(geometry.map(() => [28, 28, 16, 16, 0, 0]));
    };
    await expect(theme).toHaveValue('dark');
    await expect(root).toHaveCSS('background-color', 'rgb(10, 10, 10)');
    await expect(playButton).toHaveCSS('background-color', 'rgb(245, 245, 245)');
    await expect(colorMap).toHaveValue('grayscale');
    await expectUniformIcons();
    await expectSquareTheme();

    await theme.selectOption('light');
    await expect(root).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(playButton).toHaveCSS('background-color', 'rgb(17, 17, 17)');
    await expectUniformIcons();
    await expectSquareTheme();

    await expect(theme.locator('option')).toHaveText(['Dark', 'Light']);
    await theme.selectOption('dark');
    await expect(colorMap).toHaveValue('grayscale');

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
    await expect(page.getByRole('button', { name: 'Zoom in', exact: true })).toHaveCSS(
      'border-radius',
      '0px',
    );
    await playerPanel.evaluate((element) => {
      element.style.removeProperty('--spectral-radius');
      element.style.removeProperty('--spectral-slider-thumb-radius');
    });
    const waveformHost = page.locator('.waveform-host').first();
    await waveformHost.evaluate((element) =>
      element.style.setProperty('--spectral-waveform-bar-radius', '2px'),
    );
    await expect(defaultBar).toHaveCSS('rx', '2px');
    await waveformHost.evaluate((element) =>
      element.style.removeProperty('--spectral-waveform-bar-radius'),
    );
    await expectSquareTheme();

    await playButton.evaluate((element) => {
      element.dataset.spectralSize = 'lg';
      element.style.setProperty('--spectral-icon-size', '18px');
    });
    await expect(playButton).toHaveCSS('width', '32px');
    await expect(playButton).toHaveCSS('height', '32px');
    await expect(playButton.locator('[data-spectral-part="icon"]')).toHaveCSS(
      'width',
      '18px',
    );
    await expect(page.getByRole('button', { name: 'Stop', exact: true })).toHaveCSS(
      'width',
      '28px',
    );
    await playButton.evaluate((element) => {
      delete element.dataset.spectralSize;
      element.style.removeProperty('--spectral-icon-size');
    });
    await expectUniformIcons();
    expect(errors).toEqual([]);
  });
}
