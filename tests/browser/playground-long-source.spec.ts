/** Exercise large-file loading, bounded tiled analysis, full-recording overview, and viewport refinement. */

import { expect, test } from '@playwright/test';
import { audioFile, servePlayground } from './fixtures/playgrounds.js';

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} standalone spectrogram opens long recordings fitted to their full duration`, async ({
    page,
  }) => {
    const origin = await servePlayground(page, framework);
    await page.goto(`${origin}/spectrogram`);
    await expect(page.getByTestId('spectrogram-analysis-status')).toHaveText(
      'Analysis ready',
    );
    const sampleRate = 44100;
    await page.getByLabel('Open audio', { exact: true }).setInputFiles({
      name: 'long-stereo.wav',
      mimeType: 'audio/wav',
      buffer: audioFile({ sampleRate, frames: sampleRate * 60, channels: 2 }),
    });
    await expect(page.getByText('long-stereo.wav', { exact: true })).toBeVisible();
    const window = page.getByTestId('spectrogram-window');
    await expect(window).toHaveText('0.00–60.00 s');
    await expect(page.getByTestId('spectrogram-analysis-status')).toHaveText(
      'Analysis ready',
      { timeout: 30000 },
    );
    await expect
      .poll(() =>
        page
          .locator('.spectral-spectrogram-canvas')
          .evaluate((element: HTMLCanvasElement) => {
            const pixels = element
              .getContext('2d')!
              .getImageData(0, Math.floor(element.height / 2), element.width, 1).data;
            return Array.from(
              { length: element.width },
              (_, index) => pixels[index * 4 + 3],
            ).every((alpha) => alpha === 255);
          }),
      )
      .toBe(true);
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await expect(window).toHaveText('22.50–37.50 s');
    await expect(page.getByTestId('spectrogram-analysis-status')).toHaveText(
      'Analysis ready',
      { timeout: 30000 },
    );
    await page.getByRole('button', { name: 'Fit view' }).click();
    await expect(window).toHaveText('0.00–60.00 s');
  });
}

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} playground switches long stereo recordings to bounded viewport analysis`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const origin = await servePlayground(page, framework);
    await page.goto(`${origin}/`);
    await expect(page.getByTestId('analysis-status')).toContainText('ready');

    // At 44.1 kHz or above this decoded recording exceeds the playground's dense STFT byte budget.
    await page.evaluate(() => {
      const prototype = AudioContext.prototype;
      const decode = prototype.decodeAudioData;
      prototype.decodeAudioData = function (bytes: ArrayBuffer) {
        return new Promise<AudioBuffer>((resolve, reject) => {
          document.documentElement.dataset.decodePending = 'true';
          document.addEventListener(
            'release-test-decode',
            () => {
              prototype.decodeAudioData = decode;
              delete document.documentElement.dataset.decodePending;
              void decode.call(this, bytes).then(resolve, reject);
            },
            { once: true },
          );
        });
      };
    });
    const sampleRate = 44100;
    await page.getByLabel('Open audio', { exact: true }).setInputFiles({
      name: 'long-stereo.wav',
      mimeType: 'audio/wav',
      buffer: audioFile({ sampleRate, frames: sampleRate * 60, channels: 2 }),
    });
    const indicator = page.getByTestId('analysis-indicator');
    const timeline = page.getByRole('region', { name: 'Audio timeline' });
    const spectrogramRoot = page.locator('.spectrogram-host [data-spectral-part="root"]');
    await expect(indicator).toHaveAttribute('data-status', 'opening');
    await expect(timeline).toHaveAttribute('aria-busy', 'true');
    await expect(indicator.locator('i')).toHaveCSS(
      'animation-name',
      'spectral-loading-pulse',
    );
    await expect
      .poll(() =>
        indicator.locator('i').evaluate((element) => element.getAnimations().length),
      )
      .toBeGreaterThan(0);
    await expect(page.locator('html')).toHaveAttribute('data-decode-pending', 'true');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(indicator.locator('i')).toHaveCSS('animation-name', 'none');
    expect(
      await timeline.evaluate(
        (element) => getComputedStyle(element, '::after').animationName,
      ),
    ).toBe('none');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => document.dispatchEvent(new Event('release-test-decode')));
    await expect(indicator).toHaveAttribute('data-status', 'running');
    await expect(spectrogramRoot).toHaveAttribute('aria-busy', 'true');
    expect(
      await spectrogramRoot.evaluate((element) => {
        const label = element.querySelector(
          '[data-spectral-part="loading"]:not([hidden])',
        );
        const square = getComputedStyle(label ?? element, label ? '::before' : '::after');
        return {
          width: square.width,
          height: square.height,
          animation: square.animationName,
        };
      }),
    ).toEqual({ width: '7px', height: '7px', animation: 'spectral-loading-pulse' });
    await expect(page.getByTestId('analysis-mode')).toContainText('Overview', {
      timeout: 30000,
    });
    await expect(page.getByTestId('analysis-status')).toContainText('ready', {
      timeout: 30000,
    });
    await expect(indicator).toHaveAttribute('data-status', 'ready');
    await expect(spectrogramRoot).toHaveAttribute('aria-busy', 'false');
    await expect(indicator.locator('i')).toHaveCSS('animation-name', 'none');
    await expect(page.getByRole('alert')).toHaveCount(0);

    const initialViewport = await page.getByTestId('viewport-readout').textContent();
    expect(initialViewport).toMatch(/0\.00–60\.\d+ s/);
    const fullOverviewCoverage = () =>
      page
        .locator('.spectral-spectrogram-canvas')
        .evaluate((element: HTMLCanvasElement) => {
          const context = element.getContext('2d')!;
          const width = element.width;
          const pixels = context.getImageData(
            0,
            Math.floor(element.height / 2),
            width,
            1,
          ).data;
          return Array.from({ length: width }, (_, index) => pixels[index * 4 + 3]).every(
            (alpha) => alpha === 255,
          );
        });
    await expect.poll(fullOverviewCoverage).toBe(true);
    const playbackPosition = page.getByRole('slider', { name: 'Playback position' });
    await expect(playbackPosition).toBeEnabled();
    const seekTrack = page.locator(
      "[data-spectral-component='seek-slider'][data-spectral-part='track']",
    );
    const sliderBounds = await seekTrack.boundingBox();
    if (!sliderBounds) throw new Error('Missing playback position control');
    await page.mouse.click(
      sliderBounds.x + sliderBounds.width * 0.75,
      sliderBounds.y + sliderBounds.height / 2,
    );
    await expect
      .poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow')))
      .toBeGreaterThan(35);
    await expect(page.getByTestId('viewport-readout')).toHaveText(initialViewport ?? '');
    await expect(
      page.locator('.spectrogram-host [data-layer="playback"] line'),
    ).toHaveCount(1);

    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await expect(page.getByTestId('analysis-mode')).toContainText('Tiled');
    const zoomedViewport = await page.getByTestId('viewport-readout').textContent();
    await page.mouse.click(
      sliderBounds.x + sliderBounds.width * 0.8,
      sliderBounds.y + sliderBounds.height / 2,
    );
    await expect
      .poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow')))
      .toBeGreaterThan(45);
    await expect(page.getByTestId('viewport-readout')).not.toHaveText(
      zoomedViewport ?? '',
    );
    await expect(page.getByTestId('analysis-status')).toContainText('ready', {
      timeout: 30000,
    });
    await expect(
      page.locator('.spectrogram-host [data-layer="playback"] line'),
    ).toHaveCount(1);
    await expect(
      page.getByText('This view exceeds the tile cache.', { exact: false }),
    ).toHaveCount(0);
    await expect(page.locator('.spectral-waveform-svg rect').first()).toBeVisible();
    await expect
      .poll(() =>
        page
          .locator('.spectral-spectrogram-canvas')
          .evaluate((element: HTMLCanvasElement) => {
            const context = element.getContext('2d')!;
            return context.getImageData(
              Math.floor(element.width / 2),
              Math.floor(element.height / 2),
              1,
              1,
            ).data[3];
          }),
      )
      .toBe(255);

    const seekViewport = await page.getByTestId('viewport-readout').textContent();
    await page.getByRole('button', { name: 'Pan left', exact: true }).click();
    await expect(page.getByTestId('viewport-readout')).not.toHaveText(seekViewport ?? '');
    await expect(page.getByTestId('analysis-status')).toContainText('ready', {
      timeout: 30000,
    });
    await expect(page.getByRole('alert')).toHaveCount(0);

    await page.getByRole('button', { name: 'Zoom out', exact: true }).click();
    await expect(page.getByTestId('analysis-mode')).toContainText('Overview', {
      timeout: 30000,
    });
    await expect(page.getByTestId('analysis-status')).toContainText('ready', {
      timeout: 30000,
    });

    await page.getByRole('button', { name: 'Fit view', exact: true }).click();
    await expect(page.getByTestId('viewport-readout')).toContainText('0.00–60.');
    await expect(page.getByTestId('analysis-mode')).toContainText('Overview');
    await expect.poll(fullOverviewCoverage).toBe(true);

    const frames = await page
      .locator('.spectral-spectrogram-canvas')
      .evaluate(async (canvas: HTMLCanvasElement) => {
        const bounds = canvas.getBoundingClientRect();
        const tick = () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          );
        const coverage: boolean[] = [];
        for (const delta of [-100, -100, -100, -100, 100, 100, 100, 100]) {
          canvas.dispatchEvent(
            new WheelEvent('wheel', {
              bubbles: true,
              cancelable: true,
              deltaY: delta,
              clientX: bounds.left + bounds.width * 0.4,
              clientY: bounds.top + bounds.height * 0.5,
            }),
          );
          await tick();
          const pixels = canvas
            .getContext('2d')!
            .getImageData(0, Math.floor(canvas.height / 2), canvas.width, 1).data;
          coverage.push(
            Array.from(
              { length: canvas.width },
              (_, index) => pixels[index * 4 + 3],
            ).every((alpha) => alpha === 255),
          );
        }
        return coverage;
      });
    expect(frames).toEqual(Array(8).fill(true));
    await page.getByRole('button', { name: 'Fit view', exact: true }).click();

    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await expect(page.getByTestId('analysis-mode')).toContainText('Tiled');
    await expect(page.getByTestId('analysis-status')).toContainText('ready', {
      timeout: 30000,
    });

    await page.getByRole('button', { name: 'Load sample', exact: true }).click();
    await expect(page.getByTestId('analysis-mode')).toHaveCount(0);
    await expect(page.getByTestId('analysis-status')).toContainText('ready');
    expect(errors).toEqual([]);
  });
}
