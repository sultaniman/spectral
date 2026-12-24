/** Verify transport, seek, volume, accessibility, and playhead styling in both playground frameworks. */

import { expect, test } from '@playwright/test';
import { openWorkspace } from './fixtures/playgrounds.js';

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} workspace player controls`, async ({ page }) => {
    const errors = await openWorkspace(page, framework);
    const waveformHost = page.locator('.waveform-host').first();
    const spectrogramHost = page.locator('.spectrogram-host').first();
    const playbackPosition = page.getByRole('slider', { name: 'Playback position' });
    await expect(playbackPosition).toBeEnabled();
    const seekThumb = page.locator(
      '[data-spectral-component="seek-slider"][data-spectral-part="thumb"]',
    );
    await expect(seekThumb).toBeVisible();
    const seekTrack = page.locator(
      "[data-spectral-component='seek-slider'][data-spectral-part='track']",
    );
    await expect(seekTrack).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Speed', exact: true })).toHaveValue(
      '1',
    );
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
        (elements) =>
          new Set(elements.map((element) => getComputedStyle(element).height)).size,
      ),
    ).toBe(1);
    await expect(page.getByRole('button', { name: 'Load sample' })).toHaveCSS(
      'min-height',
      '32px',
    );
    await expect(page.getByRole('combobox', { name: 'Speed', exact: true })).toHaveCSS(
      'height',
      '28px',
    );
    await expect(page.getByRole('combobox', { name: 'Waveform style' })).toHaveCSS(
      'height',
      '26px',
    );
    await expect(page.getByRole('combobox', { name: 'Waveform style' })).toHaveCSS(
      'appearance',
      'none',
    );
    await expect(page.getByRole('checkbox', { name: 'Waveform', exact: true })).toHaveCSS(
      'width',
      '14px',
    );
    await expect(page.getByRole('checkbox', { name: 'Loop', exact: true })).toHaveCSS(
      'width',
      '14px',
    );
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.getByTestId('player-status')).toHaveText('playing');
    await expect
      .poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow')))
      .toBeGreaterThan(0.1);
    await expect(
      page.locator('.spectrogram-host [data-layer="playback"] line'),
    ).toHaveCount(1);
    await expect(page.locator('.waveform-host [data-layer="playback"] line')).toHaveCount(
      1,
    );
    const rasterPlayhead = spectrogramHost.locator('[data-layer="playback"] line');
    const waveformPlayhead = waveformHost.locator('[data-layer="playback"] line');
    await spectrogramHost.evaluate((element) => {
      element.style.setProperty('--spectral-playhead', 'rgb(255, 0, 0)');
      element.style.setProperty('--spectral-playhead-stroke-width', '3px');
      element.style.setProperty('--spectral-playhead-dasharray', '6 2');
      element.style.setProperty('--spectral-playhead-opacity', '0.5');
    });
    await expect(rasterPlayhead).toHaveCSS('stroke', 'rgb(255, 0, 0)');
    await expect(rasterPlayhead).toHaveCSS('stroke-width', '3px');
    await expect(rasterPlayhead).toHaveCSS('stroke-dasharray', '6px, 2px');
    await expect(rasterPlayhead).toHaveCSS('stroke-opacity', '0.5');
    await expect(waveformPlayhead).toHaveCSS('stroke-width', '1.5px');
    await spectrogramHost.evaluate((element) => {
      for (const token of [
        'playhead',
        'playhead-stroke-width',
        'playhead-dasharray',
        'playhead-opacity',
      ])
        element.style.removeProperty(`--spectral-${token}`);
    });
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(page.getByTestId('player-status')).toHaveText('paused');
    await page.getByRole('button', { name: 'Mute', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Unmute', exact: true }),
    ).toHaveAttribute('data-spectral-state', 'muted');
    await page.getByRole('button', { name: 'Unmute', exact: true }).click();
    const volume = page.getByRole('slider', { name: 'Volume', exact: true });
    const volumeRoot = page.locator(
      '[data-spectral-component="volume-slider"][data-spectral-part="root"]',
    );
    const volumeTrack = volumeRoot.locator('[data-spectral-part="track"]');
    const volumeValue = volumeRoot.locator('[data-spectral-part="value"]');
    await expect(volumeValue).toHaveText('100%');
    expect((await volumeTrack.boundingBox())!.width).toBeGreaterThanOrEqual(100);
    const volumeBox = (await volumeTrack.boundingBox())!;
    await page.mouse.click(
      volumeBox.x + volumeBox.width * 0.35,
      volumeBox.y + volumeBox.height / 2,
    );
    await expect
      .poll(async () => Number(await volume.getAttribute('aria-valuenow')))
      .toBeCloseTo(0.35, 1);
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
    await expect
      .poll(async () => Number(await volume.getAttribute('aria-valuenow')))
      .toBeCloseTo(level + 0.01, 2);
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
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect
      .poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow')))
      .toBe(0);

    await playbackPosition.press('ArrowRight');
    await expect
      .poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow')))
      .toBeGreaterThan(0);
    await playbackPosition.press('PageUp');
    await expect
      .poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow')))
      .toBeGreaterThan(0.5);
    await page.locator('.player-panel').evaluate((element: HTMLElement) => {
      element.style.setProperty('--spectral-accent', '#763ca3');
    });
    await expect(seekThumb).toHaveCSS('background-color', 'rgb(118, 60, 163)');
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect
      .poll(async () => Number(await playbackPosition.getAttribute('aria-valuenow')))
      .toBe(0);
    expect(errors).toEqual([]);
  });
}
