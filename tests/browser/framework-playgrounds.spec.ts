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

    const name =
      pathname === '/' || (framework === 'solid' && route.request().resourceType() === 'document')
        ? 'index.html'
        : pathname.slice(1);
    const contentType = name.endsWith('.html')
      ? 'text/html'
      : name.endsWith('.css')
        ? 'text/css'
        : name.endsWith('.ttf')
          ? 'font/ttf'
          : 'text/javascript';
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
  await expect(page.getByRole('link', { name: 'Player & waveform' })).toHaveAttribute('aria-current', 'page');
  await expect(header).toHaveAttribute('data-persistent', 'header');
  await expect(nav).toHaveAttribute('data-persistent', 'nav');
  await expect(page.getByRole('combobox', { name: 'Theme' })).toHaveValue('light');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: audioFile() });
  await expect(header.getByText('tone.wav', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Analysis', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Analysis', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(header).toHaveAttribute('data-persistent', 'header');
  await expect(nav).toHaveAttribute('data-persistent', 'nav');
  await expect(page.getByRole('combobox', { name: 'Theme' })).toHaveValue('light');
  await expect(header.getByText('tone.wav', { exact: true })).toHaveCount(0);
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

test('solid standalone player and waveform page works without a spectrogram', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const origin = await servePlayground(page, 'solid');
  await page.goto(`${origin}/`);
  await expect(page.getByTestId('analysis-status')).toContainText('ready');
  await page.evaluate(() => (document.documentElement.dataset.routeTest = 'same-document'));
  await page.getByRole('link', { name: 'Player & waveform' }).click();
  await expect(page).toHaveURL(`${origin}/player`);
  await expect(page.locator('html')).toHaveAttribute('data-route-test', 'same-document');
  await expect(page.getByRole('link', { name: 'Player & waveform' })).toHaveAttribute('aria-current', 'page');

  const waveform = page.locator('.spectral-waveform-svg');
  await expect(waveform.locator('rect').first()).toBeVisible();
  await expect(page.locator('.spectral-spectrogram-canvas')).toHaveCount(0);
  await expect(page.getByTestId('waveform-window')).toHaveText('0.00–6.00 s');

  const waveformHost = page.locator('.player-demo-waveform');
  expect((await waveformHost.boundingBox())!.height).toBeGreaterThanOrEqual(150);
  await expect(waveformHost).toHaveCSS('margin-left', '0px');
  await expect(waveformHost).toHaveCSS('margin-right', '0px');

  const plotInsets = () =>
    waveform.evaluate((element) => {
      const root = element.closest('[data-spectral-part="root"]')!.getBoundingClientRect();
      const plot = element.getBoundingClientRect();
      return [plot.left - root.left, plot.top - root.top, root.right - plot.right, root.bottom - plot.bottom].map(
        Math.round,
      );
    });
  const timeAxis = page.getByRole('checkbox', { name: 'Time axis' });
  const amplitudeAxis = page.getByRole('checkbox', { name: 'Amplitude axis' });
  await expect.poll(plotInsets).toEqual([12, 10, 12, 10]);
  await timeAxis.check();
  await expect.poll(plotInsets).toEqual([12, 10, 12, 24]);
  await amplitudeAxis.check();
  await expect.poll(plotInsets).toEqual([52, 10, 12, 24]);
  await timeAxis.uncheck();
  await expect.poll(plotInsets).toEqual([52, 10, 12, 10]);
  await amplitudeAxis.uncheck();
  await expect.poll(plotInsets).toEqual([12, 10, 12, 10]);

  const playSelection = page.getByRole('button', { name: 'Play selected region' });
  await expect(playSelection).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Clear selection' })).toBeDisabled();
  const box = await waveform.boundingBox();
  if (!box) throw new Error('Missing waveform bounds');
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 5 });
  await page.mouse.up();
  await expect(playSelection).toBeEnabled();
  const selectedText = await page.getByTestId('waveform-selection').innerText();
  const [, startText, endText] = selectedText.match(/(\d+\.\d+)–(\d+\.\d+)/) ?? [];
  const start = Number(startText);
  const end = Number(endText);
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);

  const selectionBounds = () =>
    page.locator('.waveform-host [data-layer="selections"]').evaluate((element) => {
      const selected = element.querySelector('rect');
      if (!selected) return [];

      const overlay = element.closest('svg')!.getBoundingClientRect();
      const rect = selected.getBoundingClientRect();
      return [
        Math.round(((rect.left - overlay.left) / overlay.width) * 100),
        Math.round(((rect.right - overlay.left) / overlay.width) * 100),
      ];
    });
  await expect.poll(selectionBounds).toEqual([25, 50]);
  await amplitudeAxis.check();
  await expect.poll(plotInsets).toEqual([52, 10, 12, 10]);
  await expect.poll(selectionBounds).toEqual([25, 50]);
  await expect(page.getByTestId('waveform-selection')).toHaveText(selectedText);
  await amplitudeAxis.uncheck();

  const playbackPosition = page.getByRole('slider', { name: 'Playback position' });
  await expect(playbackPosition).toBeEnabled();
  await playSelection.click();
  await expect(page.getByTestId('player-status')).toHaveText('playing');
  await expect
    .poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow')))
    .toBeGreaterThan(start + 0.15);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const pausedTime = Number(await playbackPosition.getAttribute('aria-valuenow'));
  expect(pausedTime).toBeGreaterThan(start);
  expect(pausedTime).toBeLessThan(end);
  await playSelection.click();
  expect(Number(await playbackPosition.getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(pausedTime - 0.02);
  await expect(page.getByTestId('player-status')).toHaveText('paused');
  expect(Number(await playbackPosition.getAttribute('aria-valuenow'))).toBeCloseTo(end, 1);

  await playSelection.click();
  await expect(page.getByTestId('player-status')).toHaveText('playing');
  await expect.poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow'))).toBeLessThan(end - 0.1);
  await page.getByRole('button', { name: 'Clear selection' }).click();
  await expect
    .poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow')))
    .toBeGreaterThan(end + 0.1);
  await expect(page.getByTestId('player-status')).toHaveText('playing');
  await expect(playSelection).toHaveCount(0);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByTestId('player-status')).toHaveText('playing');
  await expect.poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow'))).toBeGreaterThan(0.1);
  await expect(page.locator('.waveform-host [data-layer="playback"] line')).toHaveCount(1);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect(page.getByTestId('waveform-window')).toHaveText('1.50–4.50 s');
  await playbackPosition.press('End');
  await expect(page.getByTestId('waveform-window')).toHaveText('3.00–6.00 s');
  await page.getByRole('button', { name: 'Fit view' }).click();
  await expect(page.getByTestId('waveform-window')).toHaveText('0.00–6.00 s');

  const showWaveform = page.getByRole('checkbox', { name: 'Waveform', exact: true });
  await showWaveform.uncheck();
  await expect(waveform).toHaveCount(0);
  await expect(playbackPosition).toBeEnabled();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await showWaveform.check();
  await expect(waveform.locator('rect').first()).toBeVisible();
  await page.getByRole('combobox', { name: 'Waveform style' }).selectOption('rounded');
  await expect.poll(async () => Number(await waveform.locator('rect').first().getAttribute('rx'))).toBeGreaterThan(0);

  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: audioFile() });
  await expect(page.getByText('tone.wav', { exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Channel', exact: true })).toBeDisabled();
  await expect(waveform.locator('rect').first()).toBeVisible();
  await expect(page.getByTestId('waveform-window')).toHaveText('0.00–0.10 s');

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('link', { name: 'Analysis', exact: true }).click();
  await expect(page).toHaveURL(`${origin}/`);
  await expect(page.getByTestId('analysis-status')).toContainText('ready');
  await page.goBack();
  await expect(page).toHaveURL(`${origin}/player`);
  await expect(waveform.locator('rect').first()).toBeVisible();
  await page.reload();
  await expect(waveform.locator('rect').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('solid standalone spectrogram replays the selected time interval', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const origin = await servePlayground(page, 'solid');
  await page.goto(`${origin}/player`);
  await page.getByRole('link', { name: 'Player & spectrogram' }).click();
  await expect(page).toHaveURL(`${origin}/spectrogram`);
  await expect(page.getByRole('link', { name: 'Player & spectrogram' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'Player & spectrogram' })).toBeVisible();
  await expect(page.getByTestId('spectrogram-analysis-status')).toHaveText('Analysis ready');
  const canvas = page.locator('.spectral-spectrogram-canvas');
  await expect(canvas).toBeVisible();
  await expect(page.locator('.spectral-waveform-svg')).toHaveCount(0);
  await expect(page.getByTestId('spectrogram-window')).toHaveText('0.00–6.00 s');
  const frequencyWindow = page.getByTestId('spectrogram-frequency-window');
  await expect(frequencyWindow).toHaveText('0 Hz–12 kHz');
  const zoomSelection = page.getByRole('button', { name: 'Zoom to selection' });
  await expect(zoomSelection).toBeDisabled();
  await expect
    .poll(() =>
      canvas.evaluate((element: HTMLCanvasElement) => {
        const data = element.getContext('2d')!.getImageData(0, 0, element.width, element.height).data;
        return data.some((value, index) => index % 4 !== 3 && value > 0);
      }),
    )
    .toBe(true);

  const frequencyScale = page.getByRole('combobox', { name: 'Frequency scale' });
  await frequencyScale.selectOption('log');
  await expect(frequencyScale).toHaveValue('log');
  await frequencyScale.selectOption('linear');
  await page.getByRole('combobox', { name: 'Palette' }).selectOption('magma');
  await expect(page.getByRole('combobox', { name: 'Palette' })).toHaveValue('magma');
  const dynamicRange = page.getByRole('slider', { name: 'Dynamic range' });
  await expect(dynamicRange).toBeEnabled();
  await dynamicRange.press('Home');
  await expect(dynamicRange).toHaveAttribute('aria-valuenow', '20');
  await expect(page.getByTestId('player-time')).toHaveText('00:00.000');

  const box = await canvas.boundingBox();
  if (!box) throw new Error('Missing spectrogram bounds');
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.25);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.65, { steps: 6 });
  await page.mouse.up();
  const selection = page.getByTestId('spectrogram-selection');
  await expect(selection).toContainText('Hz');
  const [, startText, endText] = (await selection.innerText()).match(/(\d+\.\d+)–(\d+\.\d+) s/) ?? [];
  const start = Number(startText);
  const end = Number(endText);
  expect(start).toBeCloseTo(1.5, 1);
  expect(end).toBeCloseTo(3, 1);
  const overlay = page.locator('.spectrogram-host [data-layer="selections"] rect');
  await expect(overlay).toHaveCount(1);
  expect((await overlay.boundingBox())!.height).toBeLessThan(box.height);
  const selectedText = await selection.innerText();
  const selectedFrequency = selectedText.split(' · ')[1];
  await expect(zoomSelection).toBeEnabled();
  await zoomSelection.click();
  await expect(page.getByTestId('spectrogram-window')).toHaveText(`${startText}–${endText} s`);
  await expect(frequencyWindow).toHaveText(selectedFrequency);
  await expect(selection).toHaveText(selectedText);

  const position = page.getByRole('slider', { name: 'Playback position' });
  const play = page.getByRole('button', { name: 'Play selected region' });
  await play.click();
  await expect(page.getByTestId('player-status')).toHaveText('playing');
  await expect.poll(async () => Number(await position.getAttribute('aria-valuenow'))).toBeGreaterThan(start);
  await expect(page.locator('.spectrogram-host [data-layer="playback"] line')).toHaveCount(1);
  await expect(page.getByTestId('player-status')).toHaveText('paused');
  expect(Number(await position.getAttribute('aria-valuenow'))).toBeCloseTo(end, 1);
  await expect(page.getByTestId('spectrogram-window')).toHaveText(`${startText}–${endText} s`);
  await play.click();
  await expect(page.getByTestId('player-status')).toHaveText('playing');
  await expect.poll(async () => Number(await position.getAttribute('aria-valuenow'))).toBeLessThan(end - 0.1);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await page.getByRole('button', { name: 'Clear selection' }).click();
  await page.getByRole('button', { name: 'Fit view' }).click();
  await expect(page.getByTestId('spectrogram-window')).toHaveText('0.00–6.00 s');
  await expect(frequencyWindow).toHaveText('0 Hz–12 kHz');

  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.25);
  await page.mouse.wheel(0, -120);
  await expect(page.getByTestId('spectrogram-window')).not.toHaveText('0.00–6.00 s');
  await expect(frequencyWindow).not.toHaveText('0 Hz–12 kHz');
  const [zoomMin, zoomMax] = (await page.getByTestId('spectrogram-window').innerText()).match(/\d+\.\d+/g)!.map(Number);
  expect(zoomMin + (zoomMax - zoomMin) * 0.25).toBeCloseTo(1.5, 1);
  await page.mouse.wheel(0, 120);
  await expect(page.getByTestId('spectrogram-window')).toHaveText('0.00–6.00 s');
  await expect(frequencyWindow).toHaveText('0 Hz–12 kHz');
  await page.mouse.wheel(0, -120);
  await expect(page.getByTestId('spectrogram-window')).not.toHaveText('0.00–6.00 s');
  await expect(frequencyWindow).not.toHaveText('0 Hz–12 kHz');
  const zoomedFrequency = await frequencyWindow.innerText();
  const zoomedTime = await page.getByTestId('spectrogram-window').innerText();
  await page.keyboard.down('Shift');
  await page.mouse.wheel(0, -120);
  await page.keyboard.up('Shift');
  await expect(page.getByTestId('spectrogram-window')).not.toHaveText(zoomedTime);
  await expect(frequencyWindow).toHaveText(zoomedFrequency);
  const timeOnlyZoom = await page.getByTestId('spectrogram-window').innerText();
  await page.keyboard.down('Alt');
  await page.mouse.wheel(0, -120);
  await page.keyboard.up('Alt');
  await expect(frequencyWindow).not.toHaveText(zoomedFrequency);
  await expect(page.getByTestId('spectrogram-window')).toHaveText(timeOnlyZoom);
  await page.getByRole('button', { name: 'Fit view' }).click();
  await expect(page.getByTestId('spectrogram-window')).toHaveText('0.00–6.00 s');
  await expect(frequencyWindow).toHaveText('0 Hz–12 kHz');

  await page.getByRole('combobox', { name: 'Selection mode' }).selectOption('time');
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5, { steps: 5 });
  await page.mouse.up();
  await expect(selection).not.toContainText('Hz');
  await expect(overlay).toHaveCount(1);
  expect(Math.abs((await overlay.boundingBox())!.height - box.height)).toBeLessThanOrEqual(1.5);
  await zoomSelection.click();
  await expect(frequencyWindow).toHaveText('0 Hz–12 kHz');
  await expect(page.getByTestId('spectrogram-window')).not.toHaveText('0.00–6.00 s');
  await page.getByRole('button', { name: 'Clear selection' }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
  await page.getByRole('checkbox', { name: 'Spectrogram', exact: true }).uncheck();
  await expect(canvas).toHaveCount(0);
  await expect(position).toBeEnabled();
  await page.getByRole('checkbox', { name: 'Spectrogram', exact: true }).check();
  await expect(canvas).toBeVisible();

  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: audioFile() });
  await expect(page.getByText('tone.wav', { exact: true })).toBeVisible();
  await expect(page.getByTestId('spectrogram-analysis-status')).toHaveText('Analysis ready');
  await expect(page.getByRole('combobox', { name: 'Channel', exact: true })).toBeDisabled();
  await expect(page.getByTestId('spectrogram-window')).toHaveText('0.00–0.10 s');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('link', { name: 'Player & waveform' }).click();
  await expect(page).toHaveURL(`${origin}/player`);
  await expect(page.locator('.spectral-waveform-svg rect').first()).toBeVisible();
  await expect(canvas).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('solid standalone spectrogram opens long recordings fitted to their full duration', async ({ page }) => {
  const origin = await servePlayground(page, 'solid');
  await page.goto(`${origin}/spectrogram`);
  await expect(page.getByTestId('spectrogram-analysis-status')).toHaveText('Analysis ready');
  const sampleRate = 44100;
  await page.locator('input[type="file"]').setInputFiles({
    name: 'long-stereo.wav',
    mimeType: 'audio/wav',
    buffer: audioFile({ sampleRate, frames: sampleRate * 60, channels: 2 }),
  });
  await expect(page.getByText('long-stereo.wav', { exact: true })).toBeVisible();
  const window = page.getByTestId('spectrogram-window');
  await expect(window).toHaveText('0.00–60.00 s');
  await expect(page.getByTestId('spectrogram-analysis-status')).toHaveText('Analysis ready', { timeout: 30000 });
  await expect
    .poll(() =>
      page.locator('.spectral-spectrogram-canvas').evaluate((element: HTMLCanvasElement) => {
        const pixels = element.getContext('2d')!.getImageData(0, Math.floor(element.height / 2), element.width, 1).data;
        return Array.from({ length: element.width }, (_, index) => pixels[index * 4 + 3]).every(
          (alpha) => alpha === 255,
        );
      }),
    )
    .toBe(true);
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect(window).toHaveText('22.50–37.50 s');
  await expect(page.getByTestId('spectrogram-analysis-status')).toHaveText('Analysis ready', { timeout: 30000 });
  await page.getByRole('button', { name: 'Fit view' }).click();
  await expect(window).toHaveText('0.00–60.00 s');
});

test('solid spectrogram pans across both axes without replacing the selection', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const origin = await servePlayground(page, 'solid');
  await page.goto(`${origin}/spectrogram`);
  await expect(page.getByTestId('spectrogram-analysis-status')).toHaveText('Analysis ready');
  const canvas = page.locator('.spectral-spectrogram-canvas');
  const plot = page.locator('.spectrogram-host [data-spectral-part="plot"]');
  const box = await canvas.boundingBox();
  if (!box) throw new Error('Missing spectrogram bounds');
  const left = page.getByRole('button', { name: 'Pan left' });
  const right = page.getByRole('button', { name: 'Pan right' });
  const up = page.getByRole('button', { name: 'Pan up' });
  const down = page.getByRole('button', { name: 'Pan down' });
  await expect(left).toBeDisabled();
  await expect(right).toBeDisabled();
  await expect(up).toBeDisabled();
  await expect(down).toBeDisabled();

  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.25);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6, { steps: 5 });
  await page.mouse.up();
  const selection = page.getByTestId('spectrogram-selection');
  await expect(selection).toContainText('Hz');
  const originalSelection = await selection.innerText();
  await page.getByRole('button', { name: 'Zoom to selection' }).click();
  const time = page.getByTestId('spectrogram-window');
  const frequency = page.getByTestId('spectrogram-frequency-window');
  const originalTime = await time.innerText();
  const originalFrequency = await frequency.innerText();

  await right.click();
  await expect(time).not.toHaveText(originalTime);
  await expect(frequency).toHaveText(originalFrequency);
  await left.click();
  await expect(time).toHaveText(originalTime);
  await up.click();
  await expect(frequency).not.toHaveText(originalFrequency);
  await expect(time).toHaveText(originalTime);
  await down.click();
  await expect(frequency).toHaveText(originalFrequency);

  const pan = page.getByRole('button', { name: 'Pan tool' });
  await pan.click();
  await expect(pan).toHaveAttribute('aria-pressed', 'true');
  await expect(plot).toHaveCSS('cursor', 'grab');
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await expect(plot).toHaveCSS('cursor', 'grabbing');
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.65, { steps: 6 });
  await page.mouse.up();
  await expect(plot).toHaveCSS('cursor', 'grab');
  await expect(time).not.toHaveText(originalTime);
  await expect(frequency).not.toHaveText(originalFrequency);
  await expect(selection).toHaveText(originalSelection);
  const pannedTime = await time.innerText();
  const pannedFrequency = await frequency.innerText();

  await pan.click();
  await expect(pan).toHaveAttribute('aria-pressed', 'false');
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.35, { steps: 6 });
  await page.mouse.up({ button: 'middle' });
  await expect(time).not.toHaveText(pannedTime);
  await expect(frequency).not.toHaveText(pannedFrequency);
  await expect(selection).toHaveText(originalSelection);

  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.4, { steps: 5 });
  await page.mouse.up();
  await expect(selection).not.toHaveText(originalSelection);
  await expect(selection).toContainText('Hz');
  expect(errors).toEqual([]);
});

test('solid waveform and spectrogram resize committed selections with their handles', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const origin = await servePlayground(page, 'solid');
  const handles = page.locator('[data-spectral-part="selection-handle"]');
  const dragHandle = async (id: string, x: number, y: number, cancel = false) => {
    const marker = handles.filter({ visible: true }).and(page.locator(`[data-spectral-handle="${id}"]`));
    await expect(marker).toBeVisible();
    const box = await marker.boundingBox();
    if (!box) throw new Error('Missing resize handle');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 6 });
    if (cancel) await page.keyboard.press('Escape');
    await page.mouse.up();
  };

  await page.goto(`${origin}/player`);
  const waveform = page.locator('.spectral-waveform-svg');
  await expect(waveform.locator('rect').first()).toBeVisible();
  const wave = await waveform.boundingBox();
  if (!wave) throw new Error('Missing waveform');
  await page.mouse.move(wave.x + wave.width * 0.25, wave.y + wave.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(wave.x + wave.width * 0.55, wave.y + wave.height * 0.5, { steps: 5 });
  await page.mouse.up();
  await expect(handles).toHaveCount(2);
  await expect(handles.first()).toHaveCSS('rx', '0px');
  const waveHost = page.locator('.waveform-host');
  await waveHost.evaluate((element) => element.style.setProperty('--spectral-selection-handle-radius', '3px'));
  await expect(handles.first()).toHaveCSS('rx', '3px');
  await waveHost.evaluate((element) => element.style.removeProperty('--spectral-selection-handle-radius'));
  const waveSelection = page.getByTestId('waveform-selection');
  const before = await waveSelection.innerText();
  await dragHandle('time-min', wave.x + wave.width * 0.1, wave.y + wave.height * 0.5);
  await expect(waveSelection).not.toHaveText(before);
  const leftResized = await waveSelection.innerText();
  expect(leftResized.split('–')[1]).toBe(before.split('–')[1]);
  await dragHandle('time-max', wave.x + wave.width * 0.75, wave.y + wave.height * 0.5);
  await expect(waveSelection).not.toHaveText(leftResized);
  const rightResized = await waveSelection.innerText();
  expect(rightResized.split('–')[0]).toBe(leftResized.split('–')[0]);
  await dragHandle('time-max', wave.x + wave.width * 0.9, wave.y + wave.height * 0.5, true);
  await expect(waveSelection).toHaveText(rightResized);
  await expect(page.getByRole('button', { name: 'Play selected region' })).toBeEnabled();
  const leftMarker = handles.and(page.locator('[data-spectral-handle="time-min"]'));
  const leftBox = (await leftMarker.boundingBox())!;
  await page.mouse.move(leftBox.x + leftBox.width / 2 - 3, leftBox.y + leftBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(wave.x - 6, wave.y + wave.height * 0.5, { steps: 6 });
  await page.mouse.up();
  await expect(waveSelection).toHaveText(/^Selection 0\.00–/);

  await page.getByRole('link', { name: 'Player & spectrogram' }).click();
  await expect(page.getByTestId('spectrogram-analysis-status')).toHaveText('Analysis ready');
  const canvas = page.locator('.spectral-spectrogram-canvas');
  const spectrum = await canvas.boundingBox();
  if (!spectrum) throw new Error('Missing spectrogram');
  await page.mouse.move(spectrum.x + spectrum.width * 0.25, spectrum.y + spectrum.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(spectrum.x + spectrum.width * 0.55, spectrum.y + spectrum.height * 0.65, { steps: 5 });
  await page.mouse.up();
  await expect(handles).toHaveCount(8);
  const selection = page.getByTestId('spectrogram-selection');
  const [time, frequency] = (await selection.innerText()).split(' · ');
  await dragHandle('time-max-frequency-max', spectrum.x + spectrum.width * 0.75, spectrum.y + spectrum.height * 0.15);
  const [cornerTime, cornerFrequency] = (await selection.innerText()).split(' · ');
  expect(cornerTime.split('–')[0]).toBe(time.split('–')[0]);
  expect(cornerTime.split('–')[1]).not.toBe(time.split('–')[1]);
  expect(cornerFrequency.split('–')[0]).toBe(frequency.split('–')[0]);
  expect(cornerFrequency.split('–')[1]).not.toBe(frequency.split('–')[1]);
  await dragHandle('frequency-min', spectrum.x + spectrum.width * 0.5, spectrum.y + spectrum.height * 0.85);
  const [edgeTime, edgeFrequency] = (await selection.innerText()).split(' · ');
  expect(edgeTime).toBe(cornerTime);
  expect(edgeFrequency.split('–')[0]).not.toBe(cornerFrequency.split('–')[0]);
  expect(edgeFrequency.split('–')[1]).toBe(cornerFrequency.split('–')[1]);

  await page.getByRole('button', { name: 'Pan tool' }).click();
  await expect(handles).toHaveCount(0);
  await page.getByRole('button', { name: 'Pan tool' }).click();
  await expect(handles).toHaveCount(8);
  await page.getByRole('button', { name: 'Clear selection' }).click();
  await page.getByRole('combobox', { name: 'Selection mode' }).selectOption('time');
  await page.mouse.move(spectrum.x + spectrum.width * 0.2, spectrum.y + spectrum.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(spectrum.x + spectrum.width * 0.4, spectrum.y + spectrum.height * 0.5, { steps: 5 });
  await page.mouse.up();
  await expect(handles).toHaveCount(2);
  await expect(selection).not.toContainText('Hz');
  const timeOnly = await selection.innerText();
  await dragHandle('time-max', spectrum.x + spectrum.width * 0.6, spectrum.y + spectrum.height * 0.5);
  await expect(selection).not.toHaveText(timeOnly);
  await expect(selection).not.toContainText('Hz');
  expect(errors).toEqual([]);
});

for (const kind of ['player', 'spectrogram'] as const) {
  test(`solid ${kind} bounds playback when a region is selected or resized while playing`, async ({ page }) => {
    const origin = await servePlayground(page, 'solid');
    await page.goto(`${origin}/${kind}`);
    const isSpectrogram = kind === 'spectrogram';
    const plot = page.locator(isSpectrogram ? '.spectral-spectrogram-canvas' : '.spectral-waveform-svg');
    await expect(plot).toBeVisible();
    if (isSpectrogram) {
      await expect(page.getByTestId('spectrogram-analysis-status')).toHaveText('Analysis ready');
      await page.getByRole('combobox', { name: 'Selection mode' }).selectOption('time');
    }
    await page.getByRole('combobox', { name: 'Speed', exact: true }).selectOption('2');
    const status = page.getByTestId('player-status');
    const position = page.getByRole('slider', { name: 'Playback position' });
    const selection = page.getByTestId(isSpectrogram ? 'spectrogram-selection' : 'waveform-selection');
    const box = (await plot.boundingBox())!;
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(status).toHaveText('playing');
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 5 });
    await page.mouse.up();
    await expect(selection).toContainText('–');
    const selected = await selection.innerText();
    const end = Number(selected.match(/–(\d+\.\d+)/)![1]);
    await expect(status).toHaveText('paused');
    expect(Number(await position.getAttribute('aria-valuenow'))).toBeCloseTo(end, 1);

    await page.getByRole('button', { name: 'Play selected region' }).click();
    await expect(status).toHaveText('playing');
    const endHandle = page.locator('[data-spectral-part="selection-handle"][data-spectral-handle="time-max"]');
    const handle = (await endHandle.boundingBox())!;
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.4, handle.y + handle.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect(selection).not.toHaveText(selected);
    const resizedEnd = Number((await selection.innerText()).match(/–(\d+\.\d+)/)![1]);
    await expect(status).toHaveText('paused');
    expect(Number(await position.getAttribute('aria-valuenow'))).toBeCloseTo(resizedEnd, 1);
  });
}

test('double-clicking a waveform restores the full timeline while preserving the selection', async ({ page }) => {
  const origin = await servePlayground(page, 'solid');
  await page.goto(`${origin}/player`);
  const waveform = page.locator('.spectral-waveform-svg');
  await expect(waveform.locator('rect').first()).toBeVisible();
  const box = (await waveform.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.5, { steps: 5 });
  await page.mouse.up();
  const selection = page.getByTestId('waveform-selection');
  const selected = await selection.innerText();
  const window = page.getByTestId('waveform-window');
  await page.getByRole('button', { name: 'Zoom to selection' }).click();
  await expect(window).not.toHaveText('0.00–6.00 s');

  await page.mouse.dblclick(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await expect(window).toHaveText('0.00–6.00 s');
  // The pending single-click clear must stay canceled after the double-tap interval.
  await page.waitForTimeout(400);
  await expect(selection).toHaveText(selected);
  await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.5);
  await expect(page.getByRole('button', { name: 'Clear selection' })).toBeDisabled();
});

test.describe('touch plot navigation', () => {
  test.use({ hasTouch: true });

  test('double-tapping a spectrogram restores both axes in selection and pan modes', async ({ page }) => {
    const origin = await servePlayground(page, 'solid');
    await page.goto(`${origin}/spectrogram`);
    await expect(page.getByTestId('spectrogram-analysis-status')).toHaveText('Analysis ready');
    const canvas = page.locator('.spectral-spectrogram-canvas');
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.65, { steps: 5 });
    await page.mouse.up();
    const selection = page.getByTestId('spectrogram-selection');
    const selected = await selection.innerText();
    const time = page.getByTestId('spectrogram-window');
    const frequency = page.getByTestId('spectrogram-frequency-window');
    const zoom = page.getByRole('button', { name: 'Zoom to selection' });
    const doubleTap = async () => {
      await page.touchscreen.tap(box.x + box.width * 0.5, box.y + box.height * 0.5);
      await page.touchscreen.tap(box.x + box.width * 0.5, box.y + box.height * 0.5);
    };

    await zoom.click();
    await expect(time).not.toHaveText('0.00–6.00 s');
    await expect(frequency).not.toHaveText('0 Hz–12 kHz');
    await doubleTap();
    await expect(time).toHaveText('0.00–6.00 s');
    await expect(frequency).toHaveText('0 Hz–12 kHz');
    await page.waitForTimeout(400);
    await expect(selection).toHaveText(selected);

    await zoom.click();
    await page.getByRole('button', { name: 'Pan tool' }).click();
    await doubleTap();
    await expect(time).toHaveText('0.00–6.00 s');
    await expect(frequency).toHaveText('0 Hz–12 kHz');
    await expect(selection).toHaveText(selected);
  });
});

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

    const root = page.locator('html');
    const theme = page.getByRole('combobox', { name: 'Theme', exact: true });
    const playButton = page.getByRole('button', { name: 'Play', exact: true });
    const colorMap = page.getByRole('combobox', { name: 'Palette' });
    const squareParts = page.locator(
      'button, select, input[type="checkbox"], .file-picker, .timeline-panel, .plot-host, .spectrum-chart, .view-tabs, .recording-icon, .brand-mark i, .analysis-indicator i, .color-legend i, [data-spectral-part="track"], [data-spectral-part="thumb"]',
    );
    const defaultBar = page.locator('.spectral-waveform-svg [data-spectral-part="bar"]').first();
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
          const icon = element.querySelector('[data-spectral-part="icon"]')!.getBoundingClientRect();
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

    await theme.selectOption('darkroom');
    await expect(root).toHaveCSS('background-color', 'rgb(13, 12, 10)');
    await expect(playButton).toHaveCSS('background-color', 'rgb(64, 61, 56)');
    await expect(playButton).toHaveCSS('border-radius', '4px');
    await expectUniformIcons();
    expect(
      await page.evaluate(async () => {
        await document.fonts.ready;
        return [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family);
      }),
    ).toEqual(expect.arrayContaining(['DM Sans', 'DM Mono']));
    await theme.selectOption('dark');
    await expect(colorMap).toHaveValue('grayscale');

    const playerPanel = page.locator('.player-panel');
    await playerPanel.evaluate((element) => {
      element.style.setProperty('--spectral-radius', '5px');
      element.style.setProperty('--spectral-slider-thumb-radius', '9px');
    });
    await expect(playButton).toHaveCSS('border-radius', '5px');
    await expect(page.getByRole('checkbox', { name: 'Loop', exact: true })).toHaveCSS('border-radius', '5px');
    await expect(playerPanel.locator('[data-spectral-part="track"]').first()).toHaveCSS('border-radius', '5px');
    await expect(playerPanel.locator('[data-spectral-part="thumb"]').first()).toHaveCSS('border-radius', '9px');
    await expect(page.getByRole('button', { name: 'Zoom in', exact: true })).toHaveCSS('border-radius', '0px');
    await playerPanel.evaluate((element) => {
      element.style.removeProperty('--spectral-radius');
      element.style.removeProperty('--spectral-slider-thumb-radius');
    });
    const waveformHost = page.locator('.waveform-host').first();
    await waveformHost.evaluate((element) => element.style.setProperty('--spectral-waveform-bar-radius', '2px'));
    await expect(defaultBar).toHaveCSS('rx', '2px');
    await waveformHost.evaluate((element) => element.style.removeProperty('--spectral-waveform-bar-radius'));
    await expectSquareTheme();

    await playButton.evaluate((element) => {
      element.dataset.spectralSize = 'lg';
      element.style.setProperty('--spectral-icon-size', '18px');
    });
    await expect(playButton).toHaveCSS('width', '32px');
    await expect(playButton).toHaveCSS('height', '32px');
    await expect(playButton.locator('[data-spectral-part="icon"]')).toHaveCSS('width', '18px');
    await expect(page.getByRole('button', { name: 'Stop', exact: true })).toHaveCSS('width', '28px');
    await playButton.evaluate((element) => {
      delete element.dataset.spectralSize;
      element.style.removeProperty('--spectral-icon-size');
    });
    await expectUniformIcons();

    const playbackPosition = page.getByRole('slider', { name: 'Playback position' });
    await expect(playbackPosition).toBeEnabled();
    await expect(playbackPosition).toHaveAttribute('data-spectral-part', 'thumb');
    const seekTrack = page.locator("[data-spectral-component='seek-slider'][data-spectral-part='track']");
    await expect(seekTrack).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Speed', exact: true })).toHaveValue('1');
    if (framework === 'solid') {
      const thumbs = page.locator('[data-spectral-part="thumb"][data-spectral-component]');
      const tracks = page.locator('[data-spectral-part="track"][data-spectral-component]');
      await expect(thumbs).toHaveCount(4);
      await expect(tracks).toHaveCount(4);
      expect(
        await thumbs.evaluateAll(
          (elements) =>
            new Set(
              elements.map((element) => {
                const style = getComputedStyle(element);
                return `${style.width}:${style.height}:${style.borderRadius}`;
              }),
            ).size,
        ),
      ).toBe(1);
      expect(
        await tracks.evaluateAll(
          (elements) => new Set(elements.map((element) => getComputedStyle(element).height)).size,
        ),
      ).toBe(1);
      await expect(page.getByRole('button', { name: 'Load sample' })).toHaveCSS('min-height', '28px');
      await expect(page.getByRole('combobox', { name: 'Speed', exact: true })).toHaveCSS('height', '28px');
      await expect(page.getByRole('combobox', { name: 'Waveform style' })).toHaveCSS('height', '26px');
      await expect(page.getByRole('combobox', { name: 'Waveform style' })).toHaveCSS('appearance', 'none');
      await expect(page.getByRole('checkbox', { name: 'Waveform', exact: true })).toHaveCSS('width', '14px');
      await expect(page.getByRole('checkbox', { name: 'Loop', exact: true })).toHaveCSS('width', '14px');
    }
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.getByTestId('player-status')).toHaveText('playing');
    await expect.poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow'))).toBeGreaterThan(0.1);
    await expect(page.locator('.spectrogram-host [data-layer="playback"] line')).toHaveCount(1);
    await expect(page.locator('.waveform-host [data-layer="playback"] line')).toHaveCount(1);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(page.getByTestId('player-status')).toHaveText('paused');
    await page.getByRole('button', { name: 'Mute', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Unmute', exact: true })).toHaveAttribute(
      'data-spectral-state',
      'muted',
    );
    await page.getByRole('button', { name: 'Unmute', exact: true }).click();
    const volume = page.getByRole('slider', { name: 'Volume', exact: true });
    const volumeRoot = page.locator('[data-spectral-component="volume-slider"][data-spectral-part="root"]');
    const volumeTrack = volumeRoot.locator('[data-spectral-part="track"]');
    const volumeValue = volumeRoot.locator('[data-spectral-part="value"]');
    await expect(volumeValue).toHaveText('100%');
    expect((await volumeTrack.boundingBox())!.width).toBeGreaterThanOrEqual(100);
    const volumeBox = (await volumeTrack.boundingBox())!;
    await page.mouse.click(volumeBox.x + volumeBox.width * 0.35, volumeBox.y + volumeBox.height / 2);
    await expect.poll(async () => Number(await volume.getAttribute('aria-valuenow'))).toBeCloseTo(0.35, 1);
    const level = Number(await volume.getAttribute('aria-valuenow'));
    const percent = `${Math.round(level * 100)}%`;
    await expect(volumeValue).toHaveText(percent);
    await expect(page.getByRole('button', { name: 'Mute', exact: true })).toHaveAttribute(
      'data-spectral-volume-level',
      'low',
    );

    await page.getByRole('button', { name: 'Mute', exact: true }).click();
    await expect(volumeRoot).toHaveAttribute('data-spectral-state', 'muted');
    await expect(volume).toHaveAttribute('aria-valuetext', `${percent}, muted`);
    await expect(volumeValue).toHaveText(percent);
    await page.getByRole('button', { name: 'Unmute', exact: true }).click();
    await expect(volumeRoot).toHaveAttribute('data-spectral-state', 'unmuted');
    await expect(volume).toHaveAttribute('aria-valuetext', percent);

    await page.getByRole('button', { name: 'Mute', exact: true }).click();
    await volume.press('ArrowRight');
    await expect(volumeRoot).toHaveAttribute('data-spectral-state', 'unmuted');
    await expect.poll(async () => Number(await volume.getAttribute('aria-valuenow'))).toBeCloseTo(level + 0.01, 2);
    await volume.press('Home');
    await expect(volume).toHaveAttribute('aria-valuenow', '0');
    await expect(volumeValue).toHaveText('0%');
    await expect(page.getByRole('button', { name: 'Mute', exact: true })).toHaveAttribute(
      'data-spectral-volume-level',
      'zero',
    );
    await volume.press('End');
    await expect(volume).toHaveAttribute('aria-valuenow', '1');
    await expect(volumeValue).toHaveText('100%');
    await expect(page.getByRole('button', { name: 'Mute', exact: true })).toHaveAttribute(
      'data-spectral-volume-level',
      'high',
    );
    await page.getByRole('checkbox', { name: 'Loop', exact: true }).check();
    await page.getByRole('checkbox', { name: 'Loop', exact: true }).uncheck();
    await page.getByRole('combobox', { name: 'Speed', exact: true }).selectOption('1.5');
    await page.getByRole('combobox', { name: 'Speed', exact: true }).selectOption('1');
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect.poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow'))).toBe(0);

    await playbackPosition.press('ArrowRight');
    await expect.poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow'))).toBeGreaterThan(0);
    await playbackPosition.press('PageUp');
    await expect.poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow'))).toBeGreaterThan(0.5);
    await page.locator('.player-panel').evaluate((element: HTMLElement) => {
      element.style.setProperty('--spectral-accent', '#763ca3');
    });
    await expect(playbackPosition).toHaveCSS('background-color', 'rgb(118, 60, 163)');
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect.poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow'))).toBe(0);

    const canvas = page.locator('.spectral-spectrogram-canvas');
    const waveform = page.locator('.spectral-waveform-svg');
    const custom = page.getByTestId('custom-spectrum');
    await expect(canvas).toBeVisible();
    await expect(waveform.locator('rect').first()).toBeVisible();
    await expect(custom).toBeVisible();

    const timeAxis = page.locator('[data-spectral-part="time-axis"]');
    const amplitudeAxis = page.locator('.waveform-host [data-spectral-part="vertical-axis"]');
    const frequencyAxis = page.locator('.spectrogram-host [data-spectral-part="vertical-axis"]');
    const showTime = page.getByRole('checkbox', { name: 'Time axis' });
    const showAmplitude = page.getByRole('checkbox', { name: 'Amplitude axis' });
    const showFrequency = page.getByRole('checkbox', { name: 'Frequency axis' });
    const showLegend = page.getByRole('checkbox', { name: 'Color legend' });
    await expect(timeAxis.filter({ visible: true })).toHaveCount(2);
    await expect(amplitudeAxis).toBeVisible();
    await expect(frequencyAxis).toBeVisible();
    const plotBounds = await canvas.boundingBox();

    await showTime.uncheck();
    await expect(timeAxis.filter({ visible: true })).toHaveCount(0);
    await showAmplitude.uncheck();
    await expect(amplitudeAxis).toBeHidden();
    await expect(frequencyAxis).toBeVisible();
    await showFrequency.uncheck();
    await expect(frequencyAxis).toBeHidden();
    await expect(page.locator('.spectrum-axis')).toBeHidden();
    await showLegend.uncheck();
    await expect(page.locator('.color-legend')).toBeHidden();
    await expect(canvas).toBeVisible();
    expect(await canvas.boundingBox()).toEqual(plotBounds);

    await page.getByRole('button', { name: 'Compare channels' }).click();
    await expect(canvas).toHaveCount(2);
    await expect(waveform).toHaveCount(2);
    await expect(timeAxis.filter({ visible: true })).toHaveCount(0);
    await expect(amplitudeAxis.filter({ visible: true })).toHaveCount(0);
    await expect(frequencyAxis.filter({ visible: true })).toHaveCount(0);
    await showTime.check();
    await showAmplitude.check();
    await showFrequency.check();
    await showLegend.check();
    await expect(timeAxis.filter({ visible: true })).toHaveCount(4);
    await expect(amplitudeAxis.filter({ visible: true })).toHaveCount(2);
    await expect(frequencyAxis.filter({ visible: true })).toHaveCount(2);
    await expect(page.locator('.color-legend')).toBeVisible();
    await page.getByRole('button', { name: 'Single view' }).click();
    await expect(canvas).toHaveCount(1);
    await expect(waveform).toHaveCount(1);

    if (framework === 'solid') {
      const waveformStyle = page.getByRole('combobox', { name: 'Waveform style' });
      const bar = waveform.locator('[data-spectral-part="bar"]').first();
      await expect(waveformStyle).toHaveValue('square');
      await expect(bar).toHaveAttribute('rx', '0');
      const squareWidth = Number(await bar.getAttribute('width'));
      await waveformStyle.selectOption('rounded');
      await expect.poll(async () => Number(await bar.getAttribute('rx'))).toBeGreaterThan(0);
      await waveformStyle.selectOption('filled');
      await expect.poll(async () => Number(await bar.getAttribute('width'))).toBeGreaterThan(squareWidth);
      await expect(bar).toHaveAttribute('rx', '0');
      await waveformStyle.selectOption('square');
      await expect.poll(async () => Number(await bar.getAttribute('width'))).toBeCloseTo(squareWidth);
    }

    const channel = page.getByRole('combobox', { name: 'Channel', exact: true });
    await channel.selectOption('1');
    await expect(channel).toHaveValue('1');
    await channel.selectOption('0');
    const scale = page.getByRole('combobox', { name: 'Frequency scale' });
    await scale.selectOption('log');
    await expect(scale).toHaveValue('log');
    await scale.selectOption('linear');
    const palette = page.getByRole('combobox', { name: 'Palette' });
    await palette.selectOption('magma');
    await expect(palette).toHaveValue('magma');
    await palette.selectOption('viridis');
    const dynamicRange = page.getByRole('slider', { name: 'Dynamic range' });
    await dynamicRange.press('Home');
    if (framework === 'solid') await expect(dynamicRange).toHaveAttribute('aria-valuenow', '20');
    else await expect(dynamicRange).toHaveValue('20');
    await dynamicRange.press('End');
    if (framework === 'solid') await expect(dynamicRange).toHaveAttribute('aria-valuenow', '80');
    else await expect(dynamicRange).toHaveValue('80');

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

    const regionEnd = Number((await page.getByTestId('selection-readout').innerText()).match(/–(\d+\.\d+)/)![1]);
    await page.getByRole('combobox', { name: 'Speed', exact: true }).selectOption('2');
    await page.getByRole('button', { name: 'Play selected region' }).click();
    await expect(page.getByTestId('player-status')).toHaveText('playing');
    await expect(page.getByTestId('player-status')).toHaveText('paused');
    expect(Number(await playbackPosition.getAttribute('aria-valuenow'))).toBeCloseTo(regionEnd, 1);
    await page.getByRole('combobox', { name: 'Speed', exact: true }).selectOption('1');

    if (framework === 'solid') {
      const readout = page.getByTestId('selection-readout');
      const before = await readout.innerText();
      const endHandle = page.locator(
        '.waveform-host [data-spectral-part="selection-handle"][data-spectral-handle="time-max"]',
      );
      await expect(endHandle).toBeVisible();
      const handleBox = await endHandle.boundingBox();
      const waveBox = await waveform.boundingBox();
      if (!handleBox || !waveBox) throw new Error('Missing waveform selection handle');
      await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(waveBox.x + waveBox.width * 0.8, handleBox.y + handleBox.height / 2, { steps: 5 });
      await page.mouse.up();
      await expect(readout).not.toHaveText(before);
      expect((await readout.innerText()).split(' · ')[1]).toBe(before.split(' · ')[1]);
      await expect(page.locator('.spectrogram-host [data-layer="selections"] rect')).toHaveCount(1);
    }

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

    await page.setViewportSize({ width: 1280, height: 720 });
    await expect
      .poll(async () => {
        const plot = await page.locator('.spectrogram-host').boundingBox();
        const transport = await page.locator('.player-panel').boundingBox();
        return plot !== null && transport !== null && plot.y + plot.height <= transport.y;
      })
      .toBe(true);

    await page.setViewportSize({ width: 730, height: 900 });
    await expect
      .poll(async () => {
        const transport = await page.locator('.player-transport').boundingBox();
        const settings = await page.locator('.player-settings').boundingBox();
        return transport !== null && settings !== null && Math.abs(transport.y - settings.y) <= 1;
      })
      .toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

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
    await page.locator('input[type="file"]').setInputFiles({
      name: 'long-stereo.wav',
      mimeType: 'audio/wav',
      buffer: audioFile({ sampleRate, frames: sampleRate * 60, channels: 2 }),
    });
    const indicator = page.getByTestId('analysis-indicator');
    const timeline = page.getByRole('region', { name: 'Audio timeline' });
    const spectrogramRoot = page.locator('.spectrogram-host [data-spectral-part="root"]');
    await expect(indicator).toHaveAttribute('data-status', 'opening');
    await expect(timeline).toHaveAttribute('aria-busy', 'true');
    await expect(indicator.locator('i')).toHaveCSS('animation-name', 'spectral-loading-pulse');
    await expect
      .poll(() => indicator.locator('i').evaluate((element) => element.getAnimations().length))
      .toBeGreaterThan(0);
    await expect(page.locator('html')).toHaveAttribute('data-decode-pending', 'true');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(indicator.locator('i')).toHaveCSS('animation-name', 'none');
    expect(await timeline.evaluate((element) => getComputedStyle(element, '::after').animationName)).toBe('none');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => document.dispatchEvent(new Event('release-test-decode')));
    await expect(indicator).toHaveAttribute('data-status', 'running');
    await expect(spectrogramRoot).toHaveAttribute('aria-busy', 'true');
    expect(await spectrogramRoot.evaluate((element) => getComputedStyle(element, '::after').animationName)).toBe(
      'spectral-loading-pulse',
    );
    await expect(page.getByTestId('analysis-mode')).toContainText('Overview', { timeout: 30000 });
    await expect(page.getByTestId('analysis-status')).toContainText('ready', { timeout: 30000 });
    await expect(indicator).toHaveAttribute('data-status', 'ready');
    await expect(spectrogramRoot).toHaveAttribute('aria-busy', 'false');
    await expect(indicator.locator('i')).toHaveCSS('animation-name', 'none');
    await expect(page.getByRole('alert')).toHaveCount(0);

    const initialViewport = await page.getByTestId('viewport-readout').textContent();
    expect(initialViewport).toMatch(/0\.00–60\.\d+ s/);
    const fullOverviewCoverage = () =>
      page.locator('.spectral-spectrogram-canvas').evaluate((element: HTMLCanvasElement) => {
        const context = element.getContext('2d')!;
        const width = element.width;
        const pixels = context.getImageData(0, Math.floor(element.height / 2), width, 1).data;
        return Array.from({ length: width }, (_, index) => pixels[index * 4 + 3]).every((alpha) => alpha === 255);
      });
    await expect.poll(fullOverviewCoverage).toBe(true);
    const playbackPosition = page.getByRole('slider', { name: 'Playback position' });
    await expect(playbackPosition).toBeEnabled();
    const seekTrack = page.locator("[data-spectral-component='seek-slider'][data-spectral-part='track']");
    const sliderBounds = await seekTrack.boundingBox();
    if (!sliderBounds) throw new Error('Missing playback position control');
    await page.mouse.click(sliderBounds.x + sliderBounds.width * 0.75, sliderBounds.y + sliderBounds.height / 2);
    await expect.poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow'))).toBeGreaterThan(35);
    await expect(page.getByTestId('viewport-readout')).toHaveText(initialViewport ?? '');
    await expect(page.locator('.spectrogram-host [data-layer="playback"] line')).toHaveCount(1);

    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await expect(page.getByTestId('analysis-mode')).toContainText('Tiled');
    const zoomedViewport = await page.getByTestId('viewport-readout').textContent();
    await page.mouse.click(sliderBounds.x + sliderBounds.width * 0.8, sliderBounds.y + sliderBounds.height / 2);
    await expect.poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow'))).toBeGreaterThan(45);
    await expect(page.getByTestId('viewport-readout')).not.toHaveText(zoomedViewport ?? '');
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
    await expect.poll(fullOverviewCoverage).toBe(true);

    if (framework === 'solid') {
      const frames = await page.locator('.spectral-spectrogram-canvas').evaluate(async (canvas: HTMLCanvasElement) => {
        const bounds = canvas.getBoundingClientRect();
        const tick = () =>
          new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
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
          const pixels = canvas.getContext('2d')!.getImageData(0, Math.floor(canvas.height / 2), canvas.width, 1).data;
          coverage.push(
            Array.from({ length: canvas.width }, (_, index) => pixels[index * 4 + 3]).every((alpha) => alpha === 255),
          );
        }
        return coverage;
      });
      expect(frames).toEqual(Array(8).fill(true));
      await page.getByRole('button', { name: 'Fit view', exact: true }).click();
    }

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
