/** Verify waveform-only playback, selection replay, and timeline navigation without spectrogram analysis. */

import { expect, test } from '@playwright/test';
import { audioFile, servePlayground } from './fixtures/playgrounds.js';

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} standalone player and waveform page works without a spectrogram`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const origin = await servePlayground(page, framework);
    await page.goto(`${origin}/`);
    await expect(page.getByTestId('analysis-status')).toContainText('ready');
    await page.evaluate(
      () => (document.documentElement.dataset.routeTest = 'same-document'),
    );
    await page.getByRole('link', { name: 'Player & waveform' }).click();
    await expect(page).toHaveURL(`${origin}/player`);
    await expect(page.locator('html')).toHaveAttribute(
      'data-route-test',
      'same-document',
    );
    await expect(page.getByRole('link', { name: 'Player & waveform' })).toHaveAttribute(
      'aria-current',
      'page',
    );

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
        const root = element
          .closest('[data-spectral-part="root"]')!
          .getBoundingClientRect();
        const plot = element.getBoundingClientRect();
        return [
          plot.left - root.left,
          plot.top - root.top,
          root.right - plot.right,
          root.bottom - plot.bottom,
        ].map(Math.round);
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
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, {
      steps: 5,
    });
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
    expect(
      Number(await playbackPosition.getAttribute('aria-valuenow')),
    ).toBeGreaterThanOrEqual(pausedTime - 0.02);
    await expect(page.getByTestId('player-status')).toHaveText('paused');
    expect(Number(await playbackPosition.getAttribute('aria-valuenow'))).toBeCloseTo(
      end,
      1,
    );

    await playSelection.click();
    await expect(page.getByTestId('player-status')).toHaveText('playing');
    await expect
      .poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow')))
      .toBeLessThan(end - 0.1);
    await page.getByRole('button', { name: 'Clear selection' }).click();
    await expect
      .poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow')))
      .toBeGreaterThan(end + 0.1);
    await expect(page.getByTestId('player-status')).toHaveText('playing');
    await expect(playSelection).toHaveCount(0);
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.getByTestId('player-status')).toHaveText('playing');
    await expect
      .poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow')))
      .toBeGreaterThan(0.1);
    await expect(page.locator('.waveform-host [data-layer="playback"] line')).toHaveCount(
      1,
    );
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
    await expect
      .poll(async () => Number(await waveform.locator('rect').first().getAttribute('rx')))
      .toBeGreaterThan(0);

    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: audioFile() });
    await expect(page.getByText('tone.wav', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('combobox', { name: 'Channel', exact: true }),
    ).toBeDisabled();
    await expect(waveform.locator('rect').first()).toBeVisible();
    await expect(page.getByTestId('waveform-window')).toHaveText('0.00–0.10 s');

    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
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

  test(`${framework} double-clicking a waveform restores the full timeline while preserving the selection`, async ({
    page,
  }) => {
    const origin = await servePlayground(page, framework);
    await page.clock.install();
    await page.goto(`${origin}/player`);
    const waveform = page.locator('.spectral-waveform-svg');
    await expect(waveform.locator('rect').first()).toBeVisible();
    const box = (await waveform.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.5, {
      steps: 5,
    });
    await page.mouse.up();
    const selection = page.getByTestId('waveform-selection');
    const selected = await selection.innerText();
    const window = page.getByTestId('waveform-window');
    await page.getByRole('button', { name: 'Zoom to selection' }).click();
    await expect(window).not.toHaveText('0.00–6.00 s');

    await page.mouse.dblclick(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await expect(window).toHaveText('0.00–6.00 s');
    // The pending single-click clear must stay canceled after the double-tap interval.
    await page.clock.fastForward(400);
    await expect(selection).toHaveText(selected);
    await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.5);
    await expect(page.getByRole('button', { name: 'Clear selection' })).toBeDisabled();
  });
}
