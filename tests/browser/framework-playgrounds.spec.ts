/** Verify Solid playground routing, shared header lifecycle, and responsive recording metadata. */

import { expect, test } from '@playwright/test';
import { audioFile, servePlayground } from './fixtures/playgrounds.js';

test('solid shared layout stays mounted across routes', async ({ page }) => {
  const origin = await servePlayground(page, 'solid');
  await page.goto(`${origin}/`);
  await expect(page.getByTestId('analysis-status')).toContainText('ready');
  const header = page.locator('.studio-header');
  const nav = page.getByRole('navigation', { name: 'Playground pages' });
  await header.evaluate((element) => (element.dataset.persistent = 'header'));
  await nav.evaluate((element) => (element.dataset.persistent = 'nav'));
  await page.getByRole('combobox', { name: 'Theme' }).selectOption('light');
  await page.getByRole('link', { name: 'Player & waveform' }).click();
  await expect(page.getByRole('link', { name: 'Player & waveform' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(header).toHaveAttribute('data-persistent', 'header');
  await expect(nav).toHaveAttribute('data-persistent', 'nav');
  await expect(page.getByRole('combobox', { name: 'Theme' })).toHaveValue('light');
  await page.locator('input[type="file"]').setInputFiles({
    name: `${'recording-'.repeat(20)}tone.wav`,
    mimeType: 'audio/wav',
    buffer: audioFile(),
  });
  const fileName = header.locator('strong');
  await expect(fileName).toHaveText(`${'recording-'.repeat(20)}tone.wav`);
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
    await expect(fileName).toHaveCSS('text-overflow', 'clip');
    await expect
      .poll(() =>
        fileName.evaluate((element) => element.scrollWidth > element.clientWidth),
      )
      .toBe(true);
    const theme = header.getByRole('combobox', { name: 'Theme' });
    const loadSample = header.getByRole('button', { name: 'Load sample' });
    const openAudio = header.locator('.file-picker');
    for (const control of [theme, loadSample, openAudio])
      await expect(control).toHaveCSS('height', '32px');
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('link', { name: 'Analysis', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Analysis', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(header).toHaveAttribute('data-persistent', 'header');
  await expect(nav).toHaveAttribute('data-persistent', 'nav');
  await expect(page.getByRole('combobox', { name: 'Theme' })).toHaveValue('light');
  await expect(fileName).not.toHaveText(`${'recording-'.repeat(20)}tone.wav`);
  await page.getByRole('button', { name: 'Load sample' }).click();
  await expect(page.getByTestId('analysis-status')).toContainText('ready');
});

test('solid layout handles unknown and trailing-slash routes', async ({ page }) => {
  const origin = await servePlayground(page, 'solid');
  await page.goto(`${origin}/missing`);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load sample' })).toBeDisabled();
  await expect(page.getByLabel('Open audio')).toBeDisabled();
  await page.goto(`${origin}/player/`);
  await expect(page.locator('main.studio.player-demo')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load sample' })).toBeEnabled();
});
