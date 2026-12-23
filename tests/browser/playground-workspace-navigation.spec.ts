/** Verify selection-aware zoom and pan controls in both analysis playgrounds. */

import { expect, test } from '@playwright/test';
import { openWorkspace } from './fixtures/playgrounds.js';

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} workspace navigates a selection without changing it`, async ({
    page,
  }) => {
    const errors = await openWorkspace(page, framework);
    const canvas = page.locator('.spectral-spectrogram-canvas');
    await expect(canvas).toBeVisible();

    const zoom = page.getByRole('button', { name: 'Zoom to selection' });
    const left = page.getByRole('button', { name: 'Pan left' });
    const right = page.getByRole('button', { name: 'Pan right' });
    const pan = page.getByRole('button', { name: 'Pan tool' });
    const viewport = page.getByTestId('viewport-readout');
    const selection = page.getByTestId('selection-readout');
    await expect(zoom).toBeDisabled();
    await expect(left).toBeDisabled();
    await expect(right).toBeDisabled();

    const box = await canvas.boundingBox();
    if (!box) throw new Error('Missing spectrogram bounds');
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.65, {
      steps: 5,
    });
    await page.mouse.up();
    await expect(zoom).toBeEnabled();
    const selected = await selection.innerText();
    const initial = await viewport.innerText();
    await zoom.click();
    await expect(viewport).not.toHaveText(initial);
    const zoomed = await viewport.innerText();

    await right.click();
    await expect(viewport).not.toHaveText(zoomed);
    await left.click();
    await expect(viewport).toHaveText(zoomed);
    await pan.click();
    await expect(pan).toHaveAttribute('aria-pressed', 'true');
    const plot = page.locator('.spectrogram-host [data-spectral-part="plot"]');
    await expect(plot).toHaveCSS('cursor', 'grab');
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.6, {
      steps: 5,
    });
    await page.mouse.up();
    await expect(viewport).not.toHaveText(zoomed);
    await expect(selection).toHaveText(selected);

    await pan.click();
    await page.getByRole('button', { name: 'Fit view' }).click();
    await expect(viewport).toHaveText(initial);
    await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5);
    await page.mouse.wheel(0, -120);
    await expect(viewport).not.toHaveText(initial);
    await expect(selection).toHaveText(selected);
    expect(errors).toEqual([]);
  });
}
