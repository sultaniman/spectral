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

  const playSelection = page.getByRole('button', { name: 'Play selection' });
  await expect(playSelection).toBeDisabled();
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

  const playbackPosition = page.getByRole('slider', { name: 'Playback position' });
  await expect(playbackPosition).toBeEnabled();
  await playSelection.click();
  await expect(page.getByTestId('player-status')).toHaveText('playing');
  await expect
    .poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow')))
    .toBeGreaterThanOrEqual(start - 0.02);
  await expect(page.getByTestId('player-status')).toHaveText('paused');
  expect(Number(await playbackPosition.getAttribute('aria-valuenow'))).toBeCloseTo(end, 1);
  await page.getByRole('button', { name: 'Clear selection' }).click();
  await expect(playSelection).toBeDisabled();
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
    await expect(theme).toHaveValue('dark');
    await expect(root).toHaveCSS('background-color', 'rgb(10, 10, 10)');
    await expect(playButton).toHaveCSS('background-color', 'rgb(245, 245, 245)');
    await expect(colorMap).toHaveValue('grayscale');

    await theme.selectOption('light');
    await expect(root).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(playButton).toHaveCSS('background-color', 'rgb(17, 17, 17)');

    await theme.selectOption('darkroom');
    await expect(root).toHaveCSS('background-color', 'rgb(13, 12, 10)');
    await expect(playButton).toHaveCSS('background-color', 'rgb(64, 61, 56)');
    expect(
      await page.evaluate(async () => {
        await document.fonts.ready;
        return [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family);
      }),
    ).toEqual(expect.arrayContaining(['DM Sans', 'DM Mono']));
    await theme.selectOption('dark');
    await expect(colorMap).toHaveValue('grayscale');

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
      for (const name of ['Play', 'Stop', 'Mute']) {
        await expect(page.getByRole('button', { name, exact: true })).toHaveCSS('height', '28px');
        await expect(page.getByRole('button', { name, exact: true })).toHaveCSS('width', '28px');
      }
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
    await volume.press('Home');
    await expect(volume).toHaveAttribute('aria-valuenow', '0');
    await volume.press('End');
    await expect(volume).toHaveAttribute('aria-valuenow', '1');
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
    const seekTrack = page.locator("[data-spectral-component='seek-slider'][data-spectral-part='track']");
    const sliderBounds = await seekTrack.boundingBox();
    if (!sliderBounds) throw new Error('Missing playback position control');
    await page.mouse.click(sliderBounds.x + sliderBounds.width * 0.75, sliderBounds.y + sliderBounds.height / 2);
    await expect.poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow'))).toBeGreaterThan(35);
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
