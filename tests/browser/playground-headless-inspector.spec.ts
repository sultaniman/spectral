/** Verify that custom spectrum inspection remains usable when built-in plot surfaces are hidden. */

import { expect, test } from '@playwright/test';
import { audioFile, openWorkspace } from './fixtures/playgrounds.js';

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} workspace headless inspector`, async ({ page }) => {
    const errors = await openWorkspace(page, framework);
    const canvas = page.locator('.spectral-spectrogram-canvas');
    const waveform = page.locator('.spectral-waveform-svg');
    const custom = page.getByTestId('custom-spectrum');
    const plot = await canvas.boundingBox();
    if (!plot) throw new Error('Missing spectrogram bounds');
    await page.mouse.move(plot.x + plot.width * 0.25, plot.y + plot.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(plot.x + plot.width * 0.55, plot.y + plot.height * 0.65, {
      steps: 5,
    });
    await page.mouse.up();
    await expect(page.getByTestId('selection-readout')).toContainText('–');
    const previousViewport = await page.getByTestId('viewport-readout').textContent();
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await expect(page.getByTestId('viewport-readout')).not.toHaveText(
      previousViewport ?? '',
    );

    const builtIns = page.getByRole('checkbox', { name: 'Built-in plots', exact: true });
    await builtIns.uncheck();
    await expect(canvas).toHaveCount(0);
    await expect(waveform).toHaveCount(0);
    await expect(custom).toBeVisible();
    const inspector = page.getByRole('slider', { name: 'Inspect time' });
    await inspector.focus();
    await inspector.press('ArrowLeft');
    await expect(page.getByTestId('cursor-readout')).not.toContainText('—');
    await expect(page.getByTestId('analysis-status')).toContainText('ready');

    await builtIns.check();
    await expect(canvas).toBeVisible();
    await expect(
      page.locator('.spectrogram-host [data-layer="cursor"] line'),
    ).toHaveCount(1);
    await expect(page.locator('.waveform-host [data-layer="cursor"] line')).toHaveCount(
      1,
    );

    // Replacing a source also verifies that the controller still owns the worker after viewers unmount.
    await page
      .getByLabel('Open audio', { exact: true })
      .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: audioFile() });
    await expect(page.getByTestId('analysis-status')).toContainText('ready');
    await expect(custom).toBeVisible();
    await expect(
      page.locator('.spectrogram-host [data-layer="selections"] rect'),
    ).toHaveCount(0);
    await expect(page.getByTestId('viewport-readout')).not.toHaveText(
      previousViewport ?? '',
    );
    await page.getByRole('button', { name: 'Load sample', exact: true }).click();
    await expect(page.getByTestId('analysis-status')).toContainText('ready');
    expect(errors).toEqual([]);
  });
}
