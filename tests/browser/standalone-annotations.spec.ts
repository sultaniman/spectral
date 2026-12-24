/** Verify public annotation widgets using only controlled host props and callbacks. */
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import type { Annotation } from '../../packages/annotations/src/index.js';
import { buildFixture, solidFixturePlugin } from './fixtures/build-tools.js';

interface FixtureResource {
  contentType: string;
  body: string | Buffer;
}

const fixtures = new Map<string, Map<string, FixtureResource>>();

test.beforeAll(async () => {
  for (const framework of ['react', 'solid']) {
    const directory = fileURLToPath(
      new URL(`../../apps/${framework}-playground/`, import.meta.url),
    );
    const result = await buildFixture({
      configFile: false,
      root: directory,
      logLevel: 'silent',
      define: { 'process.env.NODE_ENV': JSON.stringify('production') },
      plugins:
        framework === 'solid'
          ? [
              solidFixturePlugin({
                include: /standalone-annotations\/.*\.tsx$/,
                refresh: false,
              }),
            ]
          : [],
      build: {
        write: false,
        minify: false,
        rollupOptions: {
          input: directory + 'test/standalone-annotations/main.tsx',
          preserveEntrySignatures: 'strict',
          output: { format: 'es' },
        },
      },
    });
    const output = Array.isArray(result) ? result[0].output : result.output;
    const resources = new Map<string, FixtureResource>();
    let entry = '';
    const styles: string[] = [];
    for (const item of output) {
      const path = '/' + item.fileName;
      if (item.type === 'chunk' && typeof item.code === 'string') {
        resources.set(path, { contentType: 'text/javascript', body: item.code });
        if (item.isEntry) entry = path;
      } else if (item.source !== undefined) {
        const contentType = path.endsWith('.css')
          ? 'text/css'
          : 'application/octet-stream';
        resources.set(path, {
          contentType,
          body: typeof item.source === 'string' ? item.source : Buffer.from(item.source),
        });
        if (path.endsWith('.css')) styles.push(path);
      }
    }
    if (!entry || !styles.length)
      throw new Error(`Missing ${framework} annotation fixture or styles`);
    resources.set('/', {
      contentType: 'text/html',
      body: `<!doctype html>${styles.map((style) => `<link rel="stylesheet" href="${style}">`).join('')}<div id="root"></div><script type="module" src="${entry}"></script>`,
    });
    fixtures.set(framework, resources);
  }
});

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} annotation panel and editor work independently with an external collection`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const origin = `https://standalone-annotations-${framework}.test`;
    await page.route(origin + '/**', async (route) => {
      const resource = fixtures
        .get(framework)!
        .get(new URL(route.request().url()).pathname);
      if (resource) await route.fulfill(resource);
      else await route.fulfill({ status: 404 });
    });
    await page.goto(origin);
    const panel = page.getByRole('region', { name: 'External annotations' });
    const editor = page.getByRole('form', { name: 'External editor' });
    const committed = page.getByTestId('host-annotations');
    const action = page.getByTestId('host-action');
    const values = async (): Promise<Annotation[]> =>
      JSON.parse((await committed.textContent())!);
    const select = panel.getByRole('button', { name: /^Seed marker/ });
    const edit = panel.getByRole('button', { name: 'Edit selected' });

    await expect(panel).toBeVisible();
    await expect(panel).toHaveClass('external-panel');
    await expect(panel).toHaveAttribute('data-spectral-component', 'annotation-panel');
    await expect(panel).toHaveCSS('color', 'rgb(18, 52, 86)');
    await expect(panel).toHaveCSS('display', 'grid');
    await expect(page.locator('canvas, [data-spectral-part="plot"]')).toHaveCount(0);
    await expect(panel.getByRole('heading', { name: 'Annotations (1)' })).toBeVisible();
    await expect(edit).toBeDisabled();
    const playbackActions = page.getByLabel('External playback actions');
    const playbackAvailable = page.getByLabel('Playback available');
    const jump = panel.getByRole('button', { name: 'Jump to Seed marker', exact: true });
    const list = panel.getByRole('list');
    await expect(jump).toHaveCount(0);
    await expect(list).not.toHaveAttribute('data-spectral-playback');
    await playbackActions.check();
    await expect(jump).toBeVisible();
    // Transport actions are separate native buttons and leave annotation selection alone.
    expect(
      await jump.evaluate((element) =>
        element.previousElementSibling?.getAttribute('data-spectral-part'),
      ),
    ).toBe('item');
    await jump.focus();
    await jump.press('Enter');
    await expect(action).toHaveText('jump:urn:test:standalone-annotation');
    await expect(select).toHaveAttribute('aria-pressed', 'false');
    await expect(edit).toBeDisabled();
    await playbackAvailable.uncheck();
    await expect(jump).toBeDisabled();
    await expect(select).toBeEnabled();
    await playbackAvailable.check();
    await select.click();
    await expect(select).toHaveAttribute('aria-pressed', 'true');
    await edit.click();

    await expect(editor).toHaveClass('external-editor');
    await expect(editor).toHaveAttribute('data-spectral-component', 'annotation-editor');
    await expect(editor).toHaveCSS('background-color', 'rgb(237, 242, 247)');
    await expect(editor.getByLabel('Label', { exact: true })).toHaveValue('Seed marker');
    await expect(editor.getByRole('combobox', { name: 'Type', exact: true })).toHaveValue(
      'time-point',
    );
    await expect(editor.getByLabel('Time (s)', { exact: true })).toHaveValue('1');
    await expect(editor.getByRole('button', { name: 'Amber' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await editor.getByRole('button', { name: 'Reveal' }).click();
    await expect(action).toHaveText('reveal:urn:test:standalone-annotation');
    await editor.getByLabel('Label', { exact: true }).fill('Edited by host');
    await editor.getByRole('button', { name: 'Use current selection' }).click();
    await expect(editor.getByRole('combobox', { name: 'Type', exact: true })).toHaveValue(
      'time-frequency',
    );
    await expect(editor.getByLabel('Min (Hz)', { exact: true })).toHaveValue('60');
    await expect(
      editor.getByRole('combobox', { name: 'Channel', exact: true }),
    ).toHaveValue('1');
    await expect(committed).toContainText('Seed marker');
    await expect(committed).not.toContainText('Edited by host');

    const end = editor.getByLabel('End (s)', { exact: true });
    await end.fill('5');
    await editor.getByRole('button', { name: 'Save' }).click();
    await expect(editor.getByRole('alert')).toHaveText(
      'Time must be within the source duration',
    );
    await expect(committed).toContainText('Seed marker');
    await end.fill('');
    await end.pressSequentially('2.125');
    await expect(end).toHaveValue('2.125');
    await end.press('ArrowUp');
    await expect(end).toHaveValue('2.126');
    const minFrequency = editor.getByLabel('Min (Hz)', { exact: true });
    await minFrequency.fill('');
    await minFrequency.pressSequentially('60.25');
    await expect(minFrequency).toHaveValue('60.25');
    await minFrequency.press('ArrowDown');
    await expect(minFrequency).toHaveValue('60.24');
    await expect(editor.getByRole('alert')).toHaveCount(0);

    await editor.getByRole('button', { name: 'Cyan' }).click();
    await expect(editor.getByRole('button', { name: 'Cyan' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await editor.getByLabel('Custom color').fill('#a1b2c3');
    await expect(editor.getByText('#A1B2C3', { exact: true })).toBeVisible();
    await editor.getByRole('button', { name: 'Theme default' }).click();
    await expect(editor.getByText('Theme', { exact: true })).toBeVisible();
    await editor.getByRole('button', { name: 'Cyan' }).click();
    await editor.getByRole('button', { name: 'Save' }).click();
    await expect(editor).toHaveCount(0);
    await expect(action).toHaveText('save');
    expect((await values())[0]).toMatchObject({
      id: 'urn:test:standalone-annotation',
      region: {
        kind: 'time-frequency',
        timeSeconds: { min: 1, max: 2.126 },
        frequencyHz: { min: 60.24, max: 240 },
        channelIndex: 1,
      },
      body: [
        { type: 'TextualBody', value: 'Edited by host', language: 'en' },
        'https://example.com/resource',
      ],
      motivation: 'tagging',
      color: '#22D3EE',
    });
    const editedRow = panel.getByRole('button', { name: /^Edited by host/ });
    await expect(editedRow).toHaveAttribute('aria-pressed', 'true');
    await expect(editedRow.locator('[data-spectral-part="swatch"]')).toHaveCSS(
      'background-color',
      'rgb(34, 211, 238)',
    );
    const play = panel.getByRole('button', { name: 'Play Edited by host', exact: true });
    const stop = panel.getByRole('button', { name: 'Stop Edited by host', exact: true });
    await play.focus();
    await play.press('Space');
    await expect(action).toHaveText('play:urn:test:standalone-annotation');
    await expect(stop).toBeFocused();

    await panel.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(action).toHaveText('import');
    await expect(panel.getByRole('heading', { name: 'Annotations (2)' })).toBeVisible();
    const importedRow = panel.getByRole('button', { name: /^Imported range/ });
    await panel.getByRole('button', { name: 'Play Imported range', exact: true }).click();
    await expect(action).toHaveText('play:urn:test:imported-annotation');
    await expect(play).toBeVisible();
    await expect(editedRow).toHaveAttribute('aria-pressed', 'true');
    await expect(importedRow).toHaveAttribute('aria-pressed', 'false');
    await panel
      .getByRole('button', { name: 'Stop Imported range', exact: true })
      .press('Enter');
    await expect(action).toHaveText('stop:urn:test:imported-annotation');
    await expect(
      panel.getByRole('button', { name: 'Play Imported range', exact: true }),
    ).toBeVisible();
    await panel.getByRole('button', { name: 'Export', exact: true }).click();
    await expect(action).toHaveText('export:2');
    await importedRow.click();
    await edit.click();
    await expect(editor.getByRole('combobox', { name: 'Type', exact: true })).toHaveValue(
      'time-range',
    );
    await editor.getByLabel('Label', { exact: true }).fill('Discard edit');
    await editor.getByRole('button', { name: 'Cancel' }).click();
    await expect(action).toHaveText('cancel');
    await expect(importedRow).toBeVisible();
    await edit.click();
    await editor.getByRole('button', { name: 'Delete' }).click();
    await expect(action).toHaveText('delete');
    await expect(panel.getByRole('heading', { name: 'Annotations (1)' })).toBeVisible();

    await panel.getByRole('button', { name: 'Add' }).click();
    await editor.getByLabel('Label', { exact: true }).fill('Frequency only');
    await editor
      .getByRole('combobox', { name: 'Type', exact: true })
      .selectOption('frequency-range');
    await expect(editor.getByLabel('Start (s)', { exact: true })).toHaveCount(0);
    await editor
      .getByRole('combobox', { name: 'Channel', exact: true })
      .selectOption('0');
    await editor.getByRole('button', { name: 'Create' }).click();
    await expect(editor).toHaveCount(0);
    expect((await values())[1]).toMatchObject({
      region: {
        kind: 'frequency-range',
        frequencyHz: { min: 20, max: 120 },
        channelIndex: 0,
      },
      body: { value: 'Frequency only' },
    });
    const frequencyRow = panel.getByRole('button', { name: /^Frequency only/ });
    const frequencyItem = frequencyRow.locator('..');
    await expect(
      frequencyItem.locator('[data-spectral-part="playback-action"]'),
    ).toHaveCount(0);
    // Reserve the action column even when a region has no time bounds.
    expect((await frequencyRow.boundingBox())!.width).toBeCloseTo(
      (await editedRow.boundingBox())!.width,
    );
    await playbackActions.uncheck();
    await expect(list).not.toHaveAttribute('data-spectral-playback');
    await expect(panel.locator('[data-spectral-part="playback-action"]')).toHaveCount(0);

    await page.getByLabel('External file actions').uncheck();
    await expect(panel.getByRole('button', { name: 'Import', exact: true })).toHaveCount(
      0,
    );
    await expect(panel.getByRole('button', { name: 'Export', exact: true })).toHaveCount(
      0,
    );
    expect(errors).toEqual([]);
  });
}
