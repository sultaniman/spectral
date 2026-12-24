import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { importWebAnnotation } from '../../packages/annotations/src/index.js';
import { canvasHasColor, servePlayground } from './fixtures/playgrounds.js';

test('browser example analyzes a local file and exports the selected region', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const origin = await servePlayground(page, 'browser-example', true);
  await page.goto(origin);

  const exportButton = page.getByRole('button', {
    name: 'Export selection as Web Annotation',
  });
  await expect(exportButton).toBeDisabled();
  const recording = fileURLToPath(new URL('./fixtures/750hz.mp3', import.meta.url));
  await page.getByLabel('Open audio').setInputFiles(recording);
  await expect(page.getByRole('status')).toHaveText('Ready · 750hz.mp3');

  const plot = page.getByRole('img', { name: 'Spectrogram' });
  await expect.poll(() => canvasHasColor(plot)).toBe(true);
  const bounds = await plot.boundingBox();
  if (!bounds) throw new Error('Missing spectrogram bounds');

  await page.mouse.move(bounds.x + bounds.width * 0.2, bounds.y + bounds.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.7, bounds.y + bounds.height * 0.65, {
    steps: 4,
  });
  await page.mouse.up();
  await expect(exportButton).toBeEnabled();

  const pendingDownload = page.waitForEvent('download');
  await exportButton.click();
  const download = await pendingDownload;
  expect(download.suggestedFilename()).toBe('selection.jsonld');
  const json = JSON.parse(await readFile(await download.path(), 'utf8'));
  const digest = createHash('sha256')
    .update(await readFile(recording))
    .digest('hex');
  const { annotation } = importWebAnnotation(json);
  expect(annotation?.source).toBe(`urn:spectral:playground:sha256:${digest}`);
  expect(annotation?.region).toMatchObject({ kind: 'time-frequency', channelIndex: 0 });

  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await expect(plot).toHaveCount(0);
  expect(errors).toEqual([]);
});
