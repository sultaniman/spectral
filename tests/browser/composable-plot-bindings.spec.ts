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

test('part presentation restores prior attributes and CSS priority', async ({ page }) => {
  await page.goto(`${origins.react}/test/plot-composition/`);
  const modulePath = `/@fs${fileURLToPath(new URL('../../packages/viewer/src/part-presentation.ts', import.meta.url))}`;
  const states = await page.evaluate(async (path) => {
    const { applyPartPresentation } = await import(/* @vite-ignore */ path);
    const target = document.createElement('div');
    target.className = 'viewer';
    target.style.setProperty('color', 'red', 'important');
    const restore = applyPartPresentation(target, {
      className: 'custom',
      label: 'Position',
      styles: [
        { property: 'color', value: 'blue' },
        { property: '--custom', value: '3px', priority: 'important' },
      ],
    });
    const applied = [
      target.className,
      target.getAttribute('aria-label'),
      target.style.color,
      target.style.getPropertyPriority('--custom'),
    ];
    restore();
    const restored = [
      target.className,
      target.getAttribute('aria-label'),
      target.style.color,
      target.style.getPropertyPriority('color'),
      target.style.getPropertyValue('--custom'),
    ];
    return { applied, restored };
  }, modulePath);
  expect(states.applied).toEqual(['viewer custom', 'Position', 'blue', 'important']);
  expect(states.restored).toEqual(['viewer', null, 'red', 'important', '']);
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
    await playhead.evaluate((element) =>
      element.setAttribute('data-test-identity', 'retained'),
    );
    await page.getByText('change style').click();
    await expect(playhead).toHaveAttribute('data-test-identity', 'retained');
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
    const reactWave = framework === 'react' ? await wave.elementHandle() : undefined;
    await page.getByText('toggle root').click();
    await expect(wave).toHaveCount(0);
    if (reactWave)
      expect(await reactWave.getAttribute('data-ref-attached')).toBe('released');
    await expect(spectral.locator('[data-spectral-part="surface"]')).toHaveCount(1);
    await page.getByText('toggle root').click();
    await expect(wave.locator('[data-spectral-part="surface"]')).toHaveCount(1);
    await expect(wave.locator('[data-spectral-part="selection"]')).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}
