/** Verify standalone spectrogram transport, display controls, and two-axis navigation. */

import { expect, test } from '@playwright/test';
import { audioFile, canvasHasColor, servePlayground } from './fixtures/playgrounds.js';

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} standalone spectrogram replays the selected time interval`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const origin = await servePlayground(page, framework);
    await page.goto(`${origin}/player`);
    await page.getByRole('link', { name: 'Player & spectrogram' }).click();
    await expect(page).toHaveURL(`${origin}/spectrogram`);
    await expect(
      page.getByRole('link', { name: 'Player & spectrogram' }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(
      page.getByRole('heading', { name: 'Player & spectrogram' }),
    ).toBeVisible();
    await expect(page.getByTestId('spectrogram-analysis-status')).toHaveText(
      'Analysis ready',
    );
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
          const data = element
            .getContext('2d')!
            .getImageData(0, 0, element.width, element.height).data;
          return data.some((value, index) => index % 4 !== 3 && value > 0);
        }),
      )
      .toBe(true);

    const frequencyScale = page.getByRole('combobox', { name: 'Frequency scale' });
    await frequencyScale.selectOption('log');
    await expect(frequencyWindow).not.toHaveText('0 Hz–12 kHz');
    await frequencyScale.selectOption('linear');
    await expect(frequencyWindow).toHaveText('0 Hz–12 kHz');
    await expect.poll(() => canvasHasColor(canvas)).toBe(false);
    await page.getByRole('combobox', { name: 'Palette' }).selectOption('magma');
    await expect.poll(() => canvasHasColor(canvas)).toBe(true);
    const dynamicRange = page.getByRole('slider', { name: 'Dynamic range' });
    await expect(dynamicRange).toBeEnabled();
    await dynamicRange.press('Home');
    await expect(page.locator('.color-legend')).toContainText('-20 dB');
    await expect(page.getByTestId('player-time')).toHaveText('00:00.000');

    const box = await canvas.boundingBox();
    if (!box) throw new Error('Missing spectrogram bounds');
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.65, {
      steps: 6,
    });
    await page.mouse.up();
    const selection = page.getByTestId('spectrogram-selection');
    await expect(selection).toContainText('Hz');
    const [, startText, endText] =
      (await selection.innerText()).match(/(\d+\.\d+)–(\d+\.\d+) s/) ?? [];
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
    await expect(page.getByTestId('spectrogram-window')).toHaveText(
      `${startText}–${endText} s`,
    );
    await expect(frequencyWindow).toHaveText(selectedFrequency);
    await expect(selection).toHaveText(selectedText);

    const position = page.getByRole('slider', { name: 'Playback position' });
    const play = page.getByRole('button', { name: 'Play selected region' });
    await play.click();
    await expect(page.getByTestId('player-status')).toHaveText('playing');
    await expect
      .poll(async () => Number(await position.getAttribute('aria-valuenow')))
      .toBeGreaterThan(start);
    await expect(
      page.locator('.spectrogram-host [data-layer="playback"] line'),
    ).toHaveCount(1);
    await expect(page.getByTestId('player-status')).toHaveText('paused');
    expect(Number(await position.getAttribute('aria-valuenow'))).toBeCloseTo(end, 1);
    await expect(page.getByTestId('spectrogram-window')).toHaveText(
      `${startText}–${endText} s`,
    );
    await play.click();
    await expect(page.getByTestId('player-status')).toHaveText('playing');
    await expect
      .poll(async () => Number(await position.getAttribute('aria-valuenow')))
      .toBeLessThan(end - 0.1);
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await page.getByRole('button', { name: 'Clear selection' }).click();
    await page.getByRole('button', { name: 'Fit view' }).click();
    await expect(page.getByTestId('spectrogram-window')).toHaveText('0.00–6.00 s');
    await expect(frequencyWindow).toHaveText('0 Hz–12 kHz');

    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.25);
    await page.mouse.wheel(0, -120);
    await expect(page.getByTestId('spectrogram-window')).not.toHaveText('0.00–6.00 s');
    await expect(frequencyWindow).not.toHaveText('0 Hz–12 kHz');
    const [zoomMin, zoomMax] = (await page.getByTestId('spectrogram-window').innerText())
      .match(/\d+\.\d+/g)!
      .map(Number);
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
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5, {
      steps: 5,
    });
    await page.mouse.up();
    await expect(selection).not.toContainText('Hz');
    await expect(overlay).toHaveCount(1);
    expect(
      Math.abs((await overlay.boundingBox())!.height - box.height),
    ).toBeLessThanOrEqual(1.5);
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
    await expect(page.getByTestId('spectrogram-analysis-status')).toHaveText(
      'Analysis ready',
    );
    await expect(
      page.getByRole('combobox', { name: 'Channel', exact: true }),
    ).toBeDisabled();
    await expect(page.getByTestId('spectrogram-window')).toHaveText('0.00–0.10 s');
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.getByRole('link', { name: 'Player & waveform' }).click();
    await expect(page).toHaveURL(`${origin}/player`);
    await expect(page.locator('.spectral-waveform-svg rect').first()).toBeVisible();
    await expect(canvas).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test(`${framework} spectrogram pans across both axes without replacing the selection`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const origin = await servePlayground(page, framework);
    await page.goto(`${origin}/spectrogram`);
    await expect(page.getByTestId('spectrogram-analysis-status')).toHaveText(
      'Analysis ready',
    );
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
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6, {
      steps: 5,
    });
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
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.65, {
      steps: 6,
    });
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
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.35, {
      steps: 6,
    });
    await page.mouse.up({ button: 'middle' });
    await expect(time).not.toHaveText(pannedTime);
    await expect(frequency).not.toHaveText(pannedFrequency);
    await expect(selection).toHaveText(originalSelection);

    await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.4, {
      steps: 5,
    });
    await page.mouse.up();
    await expect(selection).not.toHaveText(originalSelection);
    await expect(selection).toContainText('Hz');
    expect(errors).toEqual([]);
  });
}
