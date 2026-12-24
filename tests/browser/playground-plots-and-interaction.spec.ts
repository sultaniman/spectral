/** Verify analysis plots, scale visibility, palette changes, selections, and waveform styling in both playgrounds. */

import { expect, test } from '@playwright/test';
import { canvasHasColor, openWorkspace } from './fixtures/playgrounds.js';

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} workspace plots and interaction`, async ({ page }) => {
    const errors = await openWorkspace(page, framework);
    const waveformHost = page.locator('.waveform-host').first();
    const spectrogramHost = page.locator('.spectrogram-host').first();
    const playbackPosition = page.getByRole('slider', { name: 'Playback position' });
    const canvas = page.locator('.spectral-spectrogram-canvas');
    const waveform = page.locator('.spectral-waveform-svg');
    const custom = page.getByTestId('custom-spectrum');
    await expect(canvas).toBeVisible();
    await expect(waveform.locator('rect').first()).toBeVisible();
    await expect(custom).toBeVisible();

    const timeAxis = page.locator('[data-spectral-part="time-axis"]');
    const amplitudeAxis = page.locator(
      '.waveform-host [data-spectral-part="vertical-axis"]',
    );
    const frequencyAxis = page.locator(
      '.spectrogram-host [data-spectral-part="vertical-axis"]',
    );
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

    const waveformStyle = page.getByRole('combobox', { name: 'Waveform style' });
    const bar = waveform.locator('[data-spectral-part="bar"]').first();
    await expect(waveformStyle).toHaveValue('square');
    await expect(bar).toHaveAttribute('rx', '0');
    const squareWidth = Number(await bar.getAttribute('width'));
    await waveformStyle.selectOption('rounded');
    await expect
      .poll(async () => Number(await bar.getAttribute('rx')))
      .toBeGreaterThan(0);
    await waveformStyle.selectOption('filled');
    await expect
      .poll(async () => Number(await bar.getAttribute('width')))
      .toBeGreaterThan(squareWidth);
    await expect(bar).toHaveAttribute('rx', '0');
    await waveformStyle.selectOption('square');
    await expect
      .poll(async () => Number(await bar.getAttribute('width')))
      .toBeCloseTo(squareWidth);

    const channel = page.getByRole('combobox', { name: 'Channel', exact: true });
    const barHeights = () =>
      waveform
        .locator('[data-spectral-part="bar"]')
        .evaluateAll((bars) => bars.map((item) => item.getAttribute('height')));
    const leftHeights = await barHeights();
    await channel.selectOption('1');
    await expect.poll(barHeights).not.toEqual(leftHeights);
    await channel.selectOption('0');
    await expect.poll(barHeights).toEqual(leftHeights);

    const scale = page.getByRole('combobox', { name: 'Frequency scale' });
    const frequencyLabels = frequencyAxis.locator('text');
    const linearLabels = await frequencyLabels.allTextContents();
    await scale.selectOption('log');
    await expect.poll(() => frequencyLabels.allTextContents()).not.toEqual(linearLabels);
    await scale.selectOption('linear');
    await expect.poll(() => frequencyLabels.allTextContents()).toEqual(linearLabels);

    const palette = page.getByRole('combobox', { name: 'Palette' });
    await expect.poll(() => canvasHasColor(canvas)).toBe(false);
    await palette.selectOption('magma');
    await expect.poll(() => canvasHasColor(canvas)).toBe(true);

    const dynamicRange = page.getByRole('slider', { name: 'Dynamic range' });
    const legend = page.locator('.color-legend');
    await dynamicRange.press('Home');
    await expect(legend).toContainText('-20 dB');
    await dynamicRange.press('End');
    await expect(legend).toContainText('-80 dB');

    await expect
      .poll(() =>
        canvas.evaluate((element: HTMLCanvasElement) => {
          const context = element.getContext('2d')!;
          return (
            element.width > 0 &&
            element.height > 0 &&
            context.getImageData(
              Math.floor(element.width / 2),
              Math.floor(element.height / 2),
              1,
              1,
            ).data[3]
          );
        }),
      )
      .toBe(255);
    await expect
      .poll(() =>
        page.locator('.spectral-axes').evaluateAll((axes) => {
          if (axes.length === 0) return false;

          return axes.every((axis) => {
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
          });
        }),
      )
      .toBe(true);

    const box = await canvas.boundingBox();
    if (!box) throw new Error('Missing spectrogram bounds');
    await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.35);
    await expect(
      page.locator('.spectrogram-host [data-layer="cursor"] line'),
    ).toHaveCount(2);
    await expect(page.locator('.waveform-host [data-layer="cursor"] line')).toHaveCount(
      1,
    );
    await waveformHost.evaluate((element) => {
      element.style.setProperty('--spectral-cursor', 'rgb(0, 128, 255)');
      element.style.setProperty('--spectral-cursor-stroke-width', '2px');
      element.style.setProperty('--spectral-cursor-dasharray', '2 5');
      element.style.setProperty('--spectral-cursor-opacity', '0.75');
    });
    const waveformCursor = waveformHost.locator('[data-layer="cursor"] line');
    await expect(waveformCursor).toHaveCSS('stroke', 'rgb(0, 128, 255)');
    await expect(waveformCursor).toHaveCSS('stroke-width', '2px');
    await expect(waveformCursor).toHaveCSS('stroke-dasharray', '2px, 5px');
    await expect(waveformCursor).toHaveCSS('stroke-opacity', '0.75');
    await expect(spectrogramHost.locator('[data-layer="cursor"] line').first()).toHaveCSS(
      'stroke-width',
      '1px',
    );
    await waveformHost.evaluate((element) => {
      for (const token of [
        'cursor',
        'cursor-stroke-width',
        'cursor-dasharray',
        'cursor-opacity',
      ])
        element.style.removeProperty(`--spectral-${token}`);
    });
    await expect(page.getByTestId('cursor-readout')).not.toContainText('—');

    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.65, {
      steps: 5,
    });
    await page.mouse.up();
    await expect(
      page.locator('.spectrogram-host [data-layer="selections"] rect'),
    ).toHaveCount(1);
    await expect(
      page.locator('.waveform-host [data-layer="selections"] rect'),
    ).toHaveCount(1);

    const regionEnd = Number(
      (await page.getByTestId('selection-readout').innerText()).match(/–(\d+\.\d+)/)![1],
    );
    await page.getByRole('combobox', { name: 'Speed', exact: true }).selectOption('2');
    await page.getByRole('button', { name: 'Play selected region' }).click();
    await expect(page.getByTestId('player-status')).toHaveText('playing');
    await expect(page.getByTestId('player-status')).toHaveText('paused');
    expect(Number(await playbackPosition.getAttribute('aria-valuenow'))).toBeCloseTo(
      regionEnd,
      1,
    );
    await page.getByRole('combobox', { name: 'Speed', exact: true }).selectOption('1');

    const readout = page.getByTestId('selection-readout');
    const before = await readout.innerText();
    const endHandle = page.locator(
      '.waveform-host [data-spectral-part="selection-handle"][data-spectral-handle="time-max"]',
    );
    await expect(endHandle).toBeVisible();
    const handleBox = await endHandle.boundingBox();
    const waveBox = await waveform.boundingBox();
    if (!handleBox || !waveBox) throw new Error('Missing waveform selection handle');
    await page.mouse.move(
      handleBox.x + handleBox.width / 2,
      handleBox.y + handleBox.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      waveBox.x + waveBox.width * 0.8,
      handleBox.y + handleBox.height / 2,
      { steps: 5 },
    );
    await page.mouse.up();
    await expect(readout).not.toHaveText(before);
    expect((await readout.innerText()).split(' · ')[1]).toBe(before.split(' · ')[1]);
    await expect(
      page.locator('.spectrogram-host [data-layer="selections"] rect'),
    ).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}
