import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

async function servePlayground(page: Page, framework: 'react' | 'solid'): Promise<string> {
  const origin = `http://spectral-${framework}.test`;
  const directory = fileURLToPath(new URL(`../../apps/${framework}-playground/dist/`, import.meta.url));
  await page.route(`${origin}/**`, async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/favicon.ico') {
      await route.fulfill({ status: 204 });
      return;
    }

    const name = pathname === '/' ? 'index.html' : pathname.slice(1);
    const contentType = name.endsWith('.html') ? 'text/html' : name.endsWith('.css') ? 'text/css' : 'text/javascript';
    await route.fulfill({ path: join(directory, name), contentType });
  });
  return origin;
}

function audioFile({ sampleRate = 8000, frames = 800, channels = 1 } = {}): Buffer {
  const blockAlign = channels * 2;
  const buffer = Buffer.alloc(44 + frames * blockAlign);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(buffer.length - 8, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(channels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * blockAlign, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(frames * blockAlign, 40);

  for (let frame = 0; frame < frames; frame++) {
    const sample = Math.round(10000 * Math.sin((2 * Math.PI * 440 * frame) / sampleRate));
    for (let channel = 0; channel < channels; channel++) {
      buffer.writeInt16LE(sample, 44 + frame * blockAlign + channel * 2);
    }
  }
  return buffer;
}

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} playground shares analysis and interactions with mounted and headless-only views`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1280, height: 900 });
    const origin = await servePlayground(page, framework);
    await page.goto(`${origin}/`);
    await expect(page.getByTestId('analysis-status')).toContainText('ready');

    const playbackPosition = page.getByRole('slider', { name: 'Playback position' });
    await expect(playbackPosition).toBeEnabled();
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.getByTestId('player-status')).toHaveText('playing');
    await expect.poll(async () => Number(await playbackPosition.inputValue())).toBeGreaterThan(0.1);
    await expect(page.locator('.spectrogram-host [data-layer="playback"] line')).toHaveCount(1);
    await expect(page.locator('.waveform-host [data-layer="playback"] line')).toHaveCount(1);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(page.getByTestId('player-status')).toHaveText('paused');
    await page.getByRole('button', { name: 'Mute', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Unmute', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Unmute', exact: true }).click();
    await page.getByRole('checkbox', { name: 'Loop', exact: true }).check();
    await page.getByRole('checkbox', { name: 'Loop', exact: true }).uncheck();
    await page.getByRole('combobox', { name: 'Speed', exact: true }).selectOption('1.5');
    await page.getByRole('combobox', { name: 'Speed', exact: true }).selectOption('1');
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect.poll(async () => Number(await playbackPosition.inputValue())).toBe(0);

    const canvas = page.locator('.spectral-spectrogram-canvas');
    const waveform = page.locator('.spectral-waveform-svg');
    const custom = page.getByTestId('custom-spectrum');
    await expect(canvas).toBeVisible();
    await expect(waveform.locator('rect').first()).toBeVisible();
    await expect(custom).toBeVisible();
    await expect
      .poll(() =>
        canvas.evaluate((element: HTMLCanvasElement) => {
          const context = element.getContext('2d')!;
          return (
            element.width > 0 &&
            element.height > 0 &&
            context.getImageData(Math.floor(element.width / 2), Math.floor(element.height / 2), 1, 1).data[3]
          );
        }),
      )
      .toBe(255);
    await expect
      .poll(() =>
        page.locator('.spectral-axes').evaluateAll((axes) =>
          axes.every((axis) => {
            const bounds = axis.getBoundingClientRect();
            const labels = [...axis.querySelectorAll('text')];
            return (
              labels.length > 0 &&
              labels.every((label) => {
                const rect = label.getBoundingClientRect();
                return (
                  rect.left >= bounds.left - 1 &&
                  rect.right <= bounds.right + 1 &&
                  rect.top >= bounds.top - 1 &&
                  rect.bottom <= bounds.bottom + 1
                );
              })
            );
          }),
        ),
      )
      .toBe(true);

    const box = await canvas.boundingBox();
    if (!box) throw new Error('Missing spectrogram bounds');
    await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.35);
    await expect(page.locator('.spectrogram-host [data-layer="cursor"] line')).toHaveCount(2);
    await expect(page.locator('.waveform-host [data-layer="cursor"] line')).toHaveCount(1);
    await expect(page.getByTestId('cursor-readout')).not.toContainText('—');

    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.65, { steps: 5 });
    await page.mouse.up();
    await expect(page.locator('.spectrogram-host [data-layer="selections"] rect')).toHaveCount(1);
    await expect(page.locator('.waveform-host [data-layer="selections"] rect')).toHaveCount(1);

    const previousViewport = await page.getByTestId('viewport-readout').textContent();
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await expect(page.getByTestId('viewport-readout')).not.toHaveText(previousViewport ?? '');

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
    await expect(page.locator('.spectrogram-host [data-layer="cursor"] line')).toHaveCount(1);
    await expect(page.locator('.waveform-host [data-layer="cursor"] line')).toHaveCount(1);

    // Replacing a source also verifies that the controller still owns the worker after viewers unmount.
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: audioFile() });
    await expect(page.getByTestId('analysis-status')).toContainText('ready');
    await expect(custom).toBeVisible();
    await expect(page.locator('.spectrogram-host [data-layer="selections"] rect')).toHaveCount(0);
    await expect(page.getByTestId('viewport-readout')).not.toHaveText(previousViewport ?? '');
    await page.getByRole('button', { name: 'Load sample', exact: true }).click();
    await expect(page.getByTestId('analysis-status')).toContainText('ready');

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(canvas).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });

  test(`${framework} playground switches long stereo recordings to bounded viewport analysis`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const origin = await servePlayground(page, framework);
    await page.goto(`${origin}/`);
    await expect(page.getByTestId('analysis-status')).toContainText('ready');

    // At 44.1 kHz or above this decoded recording exceeds the playground's dense STFT byte budget.
    const sampleRate = 44100;
    await page.locator('input[type="file"]').setInputFiles({
      name: 'long-stereo.wav',
      mimeType: 'audio/wav',
      buffer: audioFile({ sampleRate, frames: sampleRate * 60, channels: 2 }),
    });
    await expect(page.getByTestId('analysis-mode')).toContainText('Tiled');
    await expect(page.getByTestId('analysis-status')).toContainText('ready', { timeout: 30000 });
    await expect(page.getByRole('alert')).toHaveCount(0);

    const initialViewport = await page.getByTestId('viewport-readout').textContent();
    expect(initialViewport).toMatch(/0\.00–\d+\.\d+ s/);
    expect(initialViewport).not.toContain('60.00');
    const playbackPosition = page.getByRole('slider', { name: 'Playback position' });
    await expect(playbackPosition).toBeEnabled();
    const sliderBounds = await playbackPosition.boundingBox();
    if (!sliderBounds) throw new Error('Missing playback position control');
    await page.mouse.click(sliderBounds.x + sliderBounds.width * 0.75, sliderBounds.y + sliderBounds.height / 2);
    await expect.poll(async () => Number(await playbackPosition.inputValue())).toBeGreaterThan(35);
    await expect(page.getByTestId('viewport-readout')).not.toHaveText(initialViewport ?? '');
    await expect(page.getByTestId('analysis-status')).toContainText('ready', { timeout: 30000 });
    await expect(page.locator('.spectrogram-host [data-layer="playback"] line')).toHaveCount(1);
    await expect(page.getByText('This view exceeds the tile cache.', { exact: false })).toHaveCount(0);
    await expect(page.locator('.spectral-waveform-svg rect').first()).toBeVisible();
    await expect
      .poll(() =>
        page.locator('.spectral-spectrogram-canvas').evaluate((element: HTMLCanvasElement) => {
          const context = element.getContext('2d')!;
          return context.getImageData(Math.floor(element.width / 2), Math.floor(element.height / 2), 1, 1).data[3];
        }),
      )
      .toBe(255);

    const seekViewport = await page.getByTestId('viewport-readout').textContent();
    await page.getByRole('button', { name: 'Pan left', exact: true }).click();
    await expect(page.getByTestId('viewport-readout')).not.toHaveText(seekViewport ?? '');
    await expect(page.getByTestId('analysis-status')).toContainText('ready', { timeout: 30000 });
    await expect(page.getByRole('alert')).toHaveCount(0);

    await page.getByRole('button', { name: 'Zoom out', exact: true }).click();
    await expect(page.getByTestId('analysis-mode')).toContainText('Overview', { timeout: 30000 });
    await expect(page.getByTestId('analysis-status')).toContainText('ready', { timeout: 30000 });

    await page.getByRole('button', { name: 'Fit view', exact: true }).click();
    await expect(page.getByTestId('viewport-readout')).toContainText('0.00–60.');
    await expect(page.getByTestId('analysis-mode')).toContainText('Overview');
    await expect
      .poll(() =>
        page.locator('.spectral-spectrogram-canvas').evaluate((element: HTMLCanvasElement) => {
          const context = element.getContext('2d')!;
          const width = element.width;
          const pixels = context.getImageData(0, Math.floor(element.height / 2), width, 1).data;
          return Array.from({ length: width }, (_, index) => pixels[index * 4 + 3]).every((alpha) => alpha === 255);
        }),
      )
      .toBe(true);

    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await expect(page.getByTestId('analysis-mode')).toContainText('Tiled');
    await expect(page.getByTestId('analysis-status')).toContainText('ready', { timeout: 30000 });

    await page.getByRole('button', { name: 'Load sample', exact: true }).click();
    await expect(page.getByTestId('analysis-mode')).toHaveCount(0);
    await expect(page.getByTestId('analysis-status')).toContainText('ready');
    expect(errors).toEqual([]);
  });
}
