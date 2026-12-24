import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { canvasHasColor, servePlayground } from './fixtures/playgrounds.js';

test('browser tools share one recording and only decode or analyze for mounted plots', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const increment = (key: 'audioContexts' | 'stftJobs') => {
      const { dataset } = document.documentElement;
      dataset[key] = String(Number(dataset[key] ?? 0) + 1);
    };
    window.AudioContext = new Proxy(window.AudioContext, {
      construct(target, args, newTarget) {
        increment('audioContexts');
        return Reflect.construct(target, args, newTarget);
      },
    });
    Worker.prototype.postMessage = new Proxy(Worker.prototype.postMessage, {
      apply(target, worker, args) {
        if (args[0]?.type === 'run') increment('stftJobs');
        return Reflect.apply(target, worker, args);
      },
    });
  });

  const origin = await servePlayground(page, 'browser-example', true);
  const audioOrigin = 'https://embed-audio.spectral.test';
  const recording = await readFile(
    new URL('../../validation/audio/speech-libri1.wav', import.meta.url),
  );
  const requests: string[] = [];
  const invalidRecording = Buffer.from([0, 1, 2, 3, 4, 5, 6, 7]);
  const sourceFailureMessage =
    /The browser could not (decode this audio|play this audio source)\./;
  await page.route(`${audioOrigin}/**`, async (route) => {
    const url = route.request().url();
    requests.push(url);
    const headers = { 'Access-Control-Allow-Origin': origin };
    if (url.endsWith('/speech.wav')) {
      await route.fulfill({ contentType: 'audio/wav', headers, body: recording });
    } else if (url.endsWith('/invalid.wav')) {
      await route.fulfill({ contentType: 'audio/wav', headers, body: invalidRecording });
    } else await route.fulfill({ status: 404, headers });
  });

  await page.goto(`${origin}/embed.html`);
  const playerToggle = page.getByRole('checkbox', { name: 'Player', exact: true });
  const waveformToggle = page.getByRole('checkbox', { name: 'Waveform', exact: true });
  const spectrumToggle = page.getByRole('checkbox', { name: 'Spectrogram', exact: true });
  const waveform = page.getByRole('img', { name: 'Waveform', exact: true });
  const spectrogram = page.getByRole('img', { name: 'Spectrogram', exact: true });
  const player = page.getByRole('region', { name: 'Audio player' });
  const seek = player.getByRole('slider', { name: 'Playback position' });
  const status = page.getByRole('status', { name: 'Recording status' });
  const documentRoot = page.locator('html');

  await waveformToggle.uncheck();
  await spectrumToggle.uncheck();
  await expect(waveform).toHaveCount(0);
  await expect(spectrogram).toHaveCount(0);
  await page
    .getByRole('textbox', { name: 'Audio URL' })
    .fill(`${audioOrigin}/speech.wav`);
  await page.getByRole('button', { name: 'Open URL' }).click();
  await expect(status).toHaveText('Opened speech.wav');
  await expect(seek).toBeEnabled();
  await player.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(player.getByRole('status')).toHaveText('Playback ended');
  await expect(documentRoot).not.toHaveAttribute('data-audio-contexts', /./);
  await expect(documentRoot).not.toHaveAttribute('data-stft-jobs', /./);

  await waveformToggle.check();
  await expect(waveform.locator('[data-spectral-part="bar"]').first()).toBeVisible();
  await expect(documentRoot).toHaveAttribute('data-audio-contexts', '1');
  await expect(documentRoot).not.toHaveAttribute('data-stft-jobs', /./);

  let failNextWorkerRequest = true;
  await page.route(`${origin}/assets/worker-*.js`, async (route) => {
    if (!failNextWorkerRequest) {
      await route.fallback();
      return;
    }

    failNextWorkerRequest = false;
    await route.abort();
  });
  await spectrumToggle.check();
  await expect(status).toContainText(/worker|load|fetch|failed/i);
  await expect(documentRoot).toHaveAttribute('data-stft-jobs', '1');
  await spectrumToggle.uncheck();
  await expect(status).toHaveText('Opened speech.wav');
  await spectrumToggle.check();
  await expect.poll(() => canvasHasColor(spectrogram)).toBe(true);
  await expect(documentRoot).toHaveAttribute('data-audio-contexts', '1');
  await expect(documentRoot).toHaveAttribute('data-stft-jobs', '2');
  expect(requests).toEqual([`${audioOrigin}/speech.wav`]);

  const bounds = await waveform.boundingBox();
  if (!bounds) throw new Error('Missing waveform bounds');
  const y = bounds.y + bounds.height * 0.5;
  await page.mouse.move(bounds.x + bounds.width * 0.2, y);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.8, y, { steps: 4 });
  await page.mouse.up();
  await expect(
    player.getByRole('button', { name: 'Play selected region' }),
  ).toBeEnabled();

  await playerToggle.uncheck();
  await expect(player).toHaveCount(0);
  await expect(waveform).toBeVisible();
  await expect(spectrogram).toBeVisible();
  await playerToggle.check();
  await expect(seek).toBeEnabled();

  await page
    .getByRole('textbox', { name: 'Audio URL' })
    .fill(`${audioOrigin}/missing.wav`);
  await page.getByRole('button', { name: 'Open URL' }).click();
  await expect(status).toContainText('404');
  await expect(seek).toBeEnabled();
  await expect.poll(() => canvasHasColor(spectrogram)).toBe(true);
  expect(requests).toEqual([`${audioOrigin}/speech.wav`, `${audioOrigin}/missing.wav`]);

  await spectrumToggle.uncheck();
  await waveformToggle.uncheck();
  await page
    .getByRole('textbox', { name: 'Audio URL' })
    .fill(`${audioOrigin}/invalid.wav`);
  await page.getByRole('button', { name: 'Open URL' }).click();
  await expect(status).toHaveText(sourceFailureMessage);
  await expect(player.getByRole('status')).toHaveText(sourceFailureMessage);
  await expect(player.getByRole('button', { name: 'Play', exact: true })).toBeDisabled();
  await expect(documentRoot).toHaveAttribute('data-audio-contexts', '1');
  expect(requests).toEqual([
    `${audioOrigin}/speech.wav`,
    `${audioOrigin}/missing.wav`,
    `${audioOrigin}/invalid.wav`,
  ]);

  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await expect(player).toHaveCount(0);
  await expect(waveform).toHaveCount(0);
  await expect(spectrogram).toHaveCount(0);
  expect(errors).toEqual([]);
});
