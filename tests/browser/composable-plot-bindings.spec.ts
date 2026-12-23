/** Verify React and Solid plot composition, part registration, reactive styling, and root disposal. */

import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const servers: ChildProcess[] = [];
const origins = { react: 'http://127.0.0.1:5191', solid: 'http://127.0.0.1:5192' };

test.beforeAll(async () => {
  for (const [framework, origin] of Object.entries(origins)) {
    const directory = fileURLToPath(
      new URL(`../../apps/${framework}-playground/`, import.meta.url),
    );
    const child = spawn(
      'node_modules/.bin/vite',
      ['--host', '127.0.0.1', '--port', new URL(origin).port, '--strictPort'],
      {
        cwd: directory,
        stdio: 'ignore',
      },
    );
    servers.push(child);
  }
  await Promise.all(
    Object.values(origins).map(async (origin) => {
      for (let attempt = 0; attempt < 100; attempt++) {
        try {
          if ((await fetch(`${origin}/test/plot-composition/`)).ok) return;
        } catch {
          /* Wait for Vite to start. */
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw new Error(`Vite did not start at ${origin}`);
    }),
  );
});
test.afterAll(() => {
  for (const server of servers) server.kill();
});

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} plot parts register, update, replace and clean up`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${origins[framework]}/test/plot-composition/`);
    const wave = page.locator('.wave-host');
    const spectral = page.locator('.spectrogram-host');
    const partsOnly = page.locator('.parts-only-host');
    if (framework === 'solid') {
      await expect(partsOnly.locator('[data-spectral-part="surface"]')).toBeVisible();
      await expect(partsOnly.locator('[data-spectral-part="playhead"]')).toHaveCount(1);
      await expect(partsOnly.locator('[data-spectral-part="selection"]')).toHaveCount(1);
    }
    await expect(wave).toHaveAttribute('id', 'wave-root');
    await expect(wave).toHaveAttribute('data-owner', 'application');
    await expect(wave).toHaveAttribute('data-ref-attached', 'yes');
    await expect(wave.locator('[data-spectral-part="surface"]')).toHaveCount(1);
    await expect(spectral.locator('[data-spectral-part="surface"]')).toHaveCount(1);
    await expect(wave.locator('[data-spectral-part="time-axis"]')).toHaveCount(1);
    await expect(wave.locator('[data-spectral-part="vertical-axis"]')).toHaveCount(1);
    await expect(page.locator('output[data-kind="waveform"]')).toHaveText('wave:first');
    await expect(page.locator('output[data-kind="spectrogram"]')).toHaveText(
      'spectrogram:first',
    );
    const playhead = wave.locator('.custom-playhead');
    await expect(playhead).toHaveAttribute('aria-label', 'Position');
    await expect
      .poll(() =>
        playhead.evaluate((element) =>
          (element as SVGElement).style.getPropertyValue(
            '--spectral-playhead-stroke-width',
          ),
        ),
      )
      .toBe('3px');
    await page.getByText('change style').click();
    await expect
      .poll(() =>
        playhead.evaluate((element) =>
          (element as SVGElement).style.getPropertyValue(
            '--spectral-playhead-stroke-width',
          ),
        ),
      )
      .toBe('5px');
    await page.getByText('toggle selection').click();
    await expect(wave.locator('[data-spectral-part="selection"]')).toHaveCount(0);
    if (framework === 'solid') {
      await expect(partsOnly.locator('[data-spectral-part="surface"]')).toBeVisible();
      await expect(partsOnly.locator('[data-spectral-part="selection"]')).toHaveCount(0);
    }
    await page.getByText('toggle selection').click();
    await expect(wave.locator('[data-spectral-part="selection"]')).toHaveCount(1);
    if (framework === 'solid') {
      await expect(partsOnly.locator('[data-spectral-part="surface"]')).toBeVisible();
      await expect(partsOnly.locator('[data-spectral-part="selection"]')).toHaveCount(1);
    }
    await page.getByText('replace source').click();
    await expect(page.locator('output[data-kind="waveform"]')).toHaveText('wave:second');
    await expect(page.locator('output[data-kind="spectrogram"]')).toHaveText(
      'spectrogram:second',
    );
    await page.getByText('replace root').click();
    await expect(page.locator('output[data-kind="waveform"]')).toHaveText(
      'wave-next:second',
    );
    await expect(wave.locator('[data-spectral-part="surface"]')).toHaveCount(1);
    await page.getByText('toggle root').click();
    await expect(wave).toHaveCount(0);
    await expect(spectral.locator('[data-spectral-part="surface"]')).toHaveCount(1);
    await page.getByText('toggle root').click();
    await expect(wave.locator('[data-spectral-part="surface"]')).toHaveCount(1);
    await expect(wave.locator('[data-spectral-part="selection"]')).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}
