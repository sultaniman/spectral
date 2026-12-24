/** Verify playground routing, shared header lifecycle, and responsive recording metadata. */

import { expect, test } from '@playwright/test';
import { audioFile, servePlayground } from './fixtures/playgrounds.js';

test('react handles unknown routes and returns to analysis through history', async ({
  page,
}) => {
  const origin = await servePlayground(page, 'react');
  await page.goto(`${origin}/missing`);
  const notFound = page.getByRole('heading', { name: 'Page not found' });
  await expect(notFound).toBeVisible();
  await expect(page.getByTestId('analysis-status')).toHaveCount(0);

  await page.getByRole('link', { name: 'Back to analysis' }).click();
  await expect(page).toHaveURL(`${origin}/`);
  await expect(page.getByTestId('analysis-status')).toContainText('ready');

  await page.goBack();
  await expect(notFound).toBeVisible();
  await page.goForward();
  await expect(page.getByTestId('analysis-status')).toContainText('ready');
});

test('solid legacy player route redirects and replaces history', async ({ page }) => {
  const origin = await servePlayground(page, 'solid');
  await page.goto(`${origin}/`);
  await page.goto(`${origin}/player.html`);
  await expect(page).toHaveURL(`${origin}/player`);
  await expect(page.getByRole('heading', { name: 'Player & waveform' })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(`${origin}/`);
  await expect(page.getByTestId('analysis-status')).toBeVisible();
});

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} shared layout stays mounted across routes`, async ({ page }) => {
    const origin = await servePlayground(page, framework);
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
    await expect(page.getByRole('heading', { name: 'Player & waveform' })).toBeVisible();
    await expect(header).toHaveAttribute('data-persistent', 'header');
    await expect(nav).toHaveAttribute('data-persistent', 'nav');
    await expect(page.getByRole('combobox', { name: 'Theme' })).toHaveValue('light');
    const fileInput = header.getByLabel('Open audio', { exact: true });
    await expect(fileInput).toBeEnabled();
    await fileInput.setInputFiles({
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
    await expect(
      page.getByRole('link', { name: 'Analysis', exact: true }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(header).toHaveAttribute('data-persistent', 'header');
    await expect(nav).toHaveAttribute('data-persistent', 'nav');
    await expect(page.getByRole('combobox', { name: 'Theme' })).toHaveValue('light');
    await expect(fileName).not.toHaveText(`${'recording-'.repeat(20)}tone.wav`);
    await expect(page.getByTestId('analysis-status')).toBeVisible();
    await page.getByRole('button', { name: 'Load sample' }).click();
    await expect(page.getByTestId('analysis-status')).toContainText('ready');
  });

  test(`${framework} layout handles unknown and trailing-slash routes`, async ({
    page,
  }) => {
    const origin = await servePlayground(page, framework);
    await page.goto(`${origin}/missing`);
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Load sample' })).toBeDisabled();
    await expect(page.getByLabel('Open audio', { exact: true })).toBeDisabled();
    await expect(
      page.getByRole('button', { name: 'Open URL', exact: true }),
    ).toBeDisabled();
    await page.goto(`${origin}/player/`);
    await expect(page.locator('main.studio.player-demo')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Load sample' })).toBeEnabled();
  });

  test(`${framework} annotations page opens example regions in a separate editable workspace`, async ({
    page,
  }) => {
    const origin = await servePlayground(page, framework);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${origin}/`);
    await expect(page.getByTestId('analysis-status')).toContainText('ready');
    const panel = page.getByRole('region', { name: 'Annotations', exact: true });
    await expect(panel.getByRole('heading', { name: 'Annotations (0)' })).toBeVisible();
    const analysisHeadings = ['Display', 'Spectrum', 'Readout'];
    for (const name of analysisHeadings)
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();

    const annotationsLink = page.getByRole('link', { name: 'Annotations', exact: true });
    await annotationsLink.click();
    await expect(annotationsLink).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { name: 'Annotated timeline' })).toBeVisible();
    const indicator = page.getByTestId('analysis-indicator');
    await expect(indicator).toHaveAttribute('data-status', 'ready');
    await expect(panel.getByRole('heading', { name: 'Annotations (4)' })).toBeVisible();
    for (const name of analysisHeadings)
      await expect(page.getByRole('heading', { name, exact: true })).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Zoom in', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('region', { name: 'Audio player' })).toBeVisible();

    for (const label of ['First note', 'Glide', 'Onset', 'Upper band']) {
      await expect(
        panel.getByRole('button', { name: new RegExp(`^${label}`) }),
      ).toBeVisible();
      await expect(
        page.locator('[data-annotation-part="label"]').filter({ hasText: label }).first(),
      ).toBeVisible();
    }
    await expect(panel.getByRole('button', { name: /^Glide/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await panel.getByRole('button', { name: 'Edit selected' }).click();
    const editor = page.getByRole('form', { name: 'Annotation editor' });
    await expect(editor.getByLabel('Label', { exact: true })).toHaveValue('Glide');
    await editor.getByLabel('Label', { exact: true }).fill('Edited glide');
    await editor.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(panel.getByRole('button', { name: /^Edited glide/ })).toBeVisible();

    page.once('dialog', (dialog) => dialog.accept());
    await page.getByLabel('Open audio', { exact: true }).setInputFiles({
      name: 'tone.wav',
      mimeType: 'audio/wav',
      buffer: audioFile(),
    });
    await expect(indicator).toHaveAttribute('data-status', 'ready');
    await expect(panel.getByRole('heading', { name: 'Annotations (0)' })).toBeVisible();
    await page.getByRole('button', { name: 'Load sample' }).click();
    await expect(panel.getByRole('heading', { name: 'Annotations (4)' })).toBeVisible();
    await expect(panel.getByRole('button', { name: /^Glide/ })).toBeVisible();

    await page.getByRole('link', { name: 'Analysis', exact: true }).click();
    await expect(panel.getByRole('heading', { name: 'Annotations (0)' })).toBeVisible();
    for (const name of analysisHeadings)
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });
}
