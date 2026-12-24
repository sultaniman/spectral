/** Verify live draft geometry and plot-driven annotation selection, moving, and resizing. */
import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  exportWebAnnotationCollection,
  importWebAnnotationCollection,
  type Annotation,
} from '../../packages/annotations/src/index.js';
import { openWorkspace, servePlayground } from './fixtures/playgrounds.js';

const source = 'urn:spectral:playground:harmonic-study';
const cue: Annotation = {
  id: 'urn:annotation:editable-cue',
  source,
  region: {
    kind: 'time-frequency',
    timeSeconds: { min: 1.2, max: 2.4 },
    frequencyHz: { min: 2200, max: 4200 },
  },
  body: { type: 'TextualBody', value: 'Editable cue' },
  color: '#22D3EE',
};
const band: Annotation = {
  id: 'urn:annotation:editable-band',
  source,
  region: { kind: 'frequency-range', frequencyHz: { min: 6500, max: 8000 } },
  body: { type: 'TextualBody', value: 'Editable band' },
};
const span: Annotation = {
  id: 'urn:annotation:editable-span',
  source,
  region: { kind: 'time-range', timeSeconds: { min: 4, max: 4.8 } },
  body: { type: 'TextualBody', value: 'Editable span' },
};
const marker: Annotation = {
  id: 'urn:annotation:editable-marker',
  source,
  region: { kind: 'time-point', timeSeconds: 5.4 },
  body: { type: 'TextualBody', value: 'Editable marker' },
};

function overlay(page: Page, plot: 'waveform' | 'spectrogram', id: string) {
  return page.locator(
    `.${plot}-host [data-layer="annotations"] [data-annotation-id="${id}"]`,
  );
}

function handle(page: Page, plot: 'waveform' | 'spectrogram', name: string, id = cue.id) {
  return page.locator(
    `.${plot}-host [data-layer="annotation-handles"][data-annotation-id="${id}"] [data-spectral-part="annotation-handle-hitbox"][data-spectral-handle="${name}"]`,
  );
}

async function attribute(locator: Locator, name: string): Promise<number> {
  const value = Number(await locator.getAttribute(name));
  expect(Number.isFinite(value)).toBe(true);
  return value;
}

async function pressTarget(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  const geometry: { box: Awaited<ReturnType<Locator['boundingBox']>> } = { box: null };
  await expect
    .poll(async () => {
      geometry.box = await target.boundingBox();
      return geometry.box !== null;
    })
    .toBe(true);
  const box = geometry.box;
  if (!box) throw new Error('Drag target is no longer visible');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  return { x, y };
}

async function drag(page: Page, target: Locator, dx: number, dy: number) {
  const { x, y } = await pressTarget(page, target);
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
}

async function exportRecords(page: Page) {
  const download = page.waitForEvent('download');
  await page
    .getByRole('region', { name: 'Annotations', exact: true })
    .getByRole('button', { name: 'Export', exact: true })
    .click();
  return importWebAnnotationCollection(
    JSON.parse(await readFile(await (await download).path(), 'utf8')),
  ).firstPage!.annotations.map(({ annotation }) => annotation!);
}

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} annotation geometry previews edits and supports direct plot selection and resize`, async ({
    page,
  }) => {
    const errors = await openWorkspace(page, framework);
    const panel = page.getByRole('region', { name: 'Annotations', exact: true });
    const editor = page.getByRole('form', { name: 'Annotation editor' });
    const playbackSelection = page.getByTestId('selection-readout');
    const canvas = page.locator('.spectral-spectrogram-canvas').first();
    const plot = (await canvas.boundingBox())!;

    // Establish a playback range outside every imported annotation.
    await page.mouse.move(plot.x + plot.width * 0.02, plot.y + plot.height * 0.8);
    await page.mouse.down();
    await page.mouse.move(plot.x + plot.width * 0.1, plot.y + plot.height * 0.94, {
      steps: 5,
    });
    await page.mouse.up();
    await expect(playbackSelection).toContainText('Hz');
    const playbackRange = await playbackSelection.innerText();

    await page.getByLabel('Import annotations', { exact: true }).setInputFiles({
      name: 'editable.jsonld',
      mimeType: 'application/ld+json',
      buffer: Buffer.from(
        JSON.stringify(
          exportWebAnnotationCollection({
            id: 'urn:collection:editable',
            pageId: 'urn:page:editable',
            items: [cue, band, span, marker],
          }),
        ),
      ),
    });
    const region = overlay(page, 'spectrogram', cue.id).locator(
      '[data-annotation-part="geometry"]',
    );
    const waveRegion = overlay(page, 'waveform', cue.id).locator(
      '[data-annotation-part="geometry"]',
    );
    await expect(region).toBeVisible();
    const width = await attribute(region, 'width');
    const height = await attribute(region, 'height');
    const y = await attribute(region, 'y');
    const waveWidth = await attribute(waveRegion, 'width');

    // A stationary click selects the annotation through the plot, without clearing playback selection.
    await region.click();
    await expect(panel.getByRole('button', { name: /^Editable cue/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(handle(page, 'spectrogram', 'time-max')).toBeVisible();
    await expect(playbackSelection).toHaveText(playbackRange);

    // Dragging the annotation body moves both linked overlays without changing its size.
    const x = await attribute(region, 'x');
    const waveX = await attribute(waveRegion, 'x');
    const body = await pressTarget(page, region);
    await page.mouse.move(body.x + plot.width * 0.05, body.y - plot.height * 0.05, {
      steps: 6,
    });
    await expect(editor).toBeVisible();
    await expect.poll(() => attribute(region, 'x')).toBeGreaterThan(x);
    await expect.poll(() => attribute(region, 'y')).toBeLessThan(y);
    await expect.poll(() => attribute(waveRegion, 'x')).toBeGreaterThan(waveX);
    await expect.poll(() => attribute(region, 'width')).toBeCloseTo(width);
    await expect.poll(() => attribute(region, 'height')).toBeCloseTo(height);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(editor).toBeHidden();
    await expect.poll(() => attribute(region, 'x')).toBeCloseTo(x);
    await expect.poll(() => attribute(region, 'y')).toBeCloseTo(y);
    await expect(playbackSelection).toHaveText(playbackRange);

    // Pressing a resize notch without dragging opens the editor and leaves a valid draft on release.
    await pressTarget(page, handle(page, 'spectrogram', 'time-max'));
    await expect(editor).toBeVisible();
    await page.mouse.up();
    await expect(editor).toBeVisible();
    await expect(editor.getByLabel('End (s)', { exact: true })).toHaveValue('2.4');
    await expect.poll(() => attribute(region, 'width')).toBeCloseTo(width);
    await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(editor).toBeHidden();

    // Escape still cancels a captured resize and restores the original geometry.
    const position = await pressTarget(page, handle(page, 'spectrogram', 'time-max'));
    await page.mouse.move(position.x + plot.width * 0.05, position.y, { steps: 5 });
    await expect.poll(() => attribute(region, 'width')).toBeGreaterThan(width);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(editor).toBeHidden();
    await expect.poll(() => attribute(region, 'width')).toBeCloseTo(width);

    // Valid numeric edits update both linked projections immediately; a canceled draft restores geometry.
    await panel.getByRole('button', { name: 'Edit selected' }).click();
    await expect(editor.getByLabel('Label', { exact: true })).toBeFocused();
    const endField = editor.getByLabel('End (s)', { exact: true });
    await endField.fill('');
    await endField.pressSequentially('3.125');
    await expect(endField).toHaveValue('3.125');
    await expect.poll(() => attribute(region, 'width')).toBeGreaterThan(width);
    await expect.poll(() => attribute(waveRegion, 'width')).toBeGreaterThan(waveWidth);
    const minField = editor.getByLabel('Min (Hz)', { exact: true });
    await minField.fill('');
    await minField.pressSequentially('1500.25');
    await expect(minField).toHaveValue('1500.25');
    await expect.poll(() => attribute(region, 'height')).toBeGreaterThan(height);
    const maxField = editor.getByLabel('Max (Hz)', { exact: true });
    await maxField.fill('');
    await maxField.pressSequentially('5100.75');
    await expect(maxField).toHaveValue('5100.75');
    await expect.poll(() => attribute(region, 'y')).toBeLessThan(y);
    expect((await exportRecords(page)).find(({ id }) => id === cue.id)?.region).toEqual(
      cue.region,
    );
    await expect(playbackSelection).toHaveText(playbackRange);
    await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(editor).toBeHidden();
    await expect.poll(() => attribute(region, 'width')).toBeCloseTo(width);
    await expect.poll(() => attribute(region, 'height')).toBeCloseTo(height);
    await expect.poll(() => attribute(region, 'y')).toBeCloseTo(y);

    // Resizing an active annotation opens a draft and updates numeric inputs and both plots.
    await region.click();
    await drag(page, handle(page, 'spectrogram', 'time-max'), plot.width * 0.08, 0);
    await expect(editor).toBeVisible();
    await expect
      .poll(async () =>
        Number(await editor.getByLabel('End (s)', { exact: true }).inputValue()),
      )
      .toBeGreaterThan(2.4);
    await expect.poll(() => attribute(region, 'width')).toBeGreaterThan(width);
    await drag(
      page,
      handle(page, 'spectrogram', 'frequency-max'),
      0,
      -plot.height * 0.04,
    );
    await expect
      .poll(async () =>
        Number(await editor.getByLabel('Max (Hz)', { exact: true }).inputValue()),
      )
      .toBeGreaterThan(4200);
    const end = Number(await editor.getByLabel('End (s)', { exact: true }).inputValue());
    const max = Number(await editor.getByLabel('Max (Hz)', { exact: true }).inputValue());
    await editor.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(editor).toBeHidden();
    expect((await exportRecords(page)).find(({ id }) => id === cue.id)?.region).toEqual({
      kind: 'time-frequency',
      timeSeconds: { min: 1.2, max: end },
      frequencyHz: { min: 2200, max },
    });
    await expect(playbackSelection).toHaveText(playbackRange);

    // Time and frequency only regions expose only their real axes, and remain editable by drag.
    await overlay(page, 'waveform', span.id)
      .locator('[data-annotation-part="label-background"]')
      .click();
    await expect(handle(page, 'waveform', 'time-max', span.id)).toBeVisible();
    await drag(
      page,
      handle(page, 'waveform', 'time-max', span.id),
      -plot.width * 0.03,
      0,
    );
    await expect(editor).toBeVisible();
    await expect
      .poll(async () =>
        Number(await editor.getByLabel('End (s)', { exact: true }).inputValue()),
      )
      .toBeLessThan(4.8);
    await editor.getByRole('button', { name: 'Save', exact: true }).click();
    await overlay(page, 'spectrogram', band.id)
      .locator('[data-annotation-part="label-background"]')
      .click();
    await expect(handle(page, 'spectrogram', 'frequency-min', band.id)).toBeVisible();
    await expect(handle(page, 'spectrogram', 'time-max', band.id)).toHaveCount(0);
    await expect(handle(page, 'waveform', 'frequency-min', band.id)).toHaveCount(0);
    await drag(
      page,
      handle(page, 'spectrogram', 'frequency-min', band.id),
      0,
      plot.height * 0.04,
    );
    await expect(editor).toBeVisible();
    await expect
      .poll(async () =>
        Number(await editor.getByLabel('Min (Hz)', { exact: true }).inputValue()),
      )
      .toBeLessThan(6500);
    await editor.getByRole('button', { name: 'Save', exact: true }).click();
    await overlay(page, 'waveform', marker.id)
      .locator('[data-annotation-part="label-background"]')
      .click();
    await expect(panel.getByRole('button', { name: /^Editable marker/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // The label of a marker is also a move target. Saving publishes its new time.
    await drag(
      page,
      overlay(page, 'waveform', marker.id).locator(
        '[data-annotation-part="label-background"]',
      ),
      -plot.width * 0.05,
      0,
    );
    await expect(editor).toBeVisible();
    const movedTime = Number(
      await editor.getByLabel('Time (s)', { exact: true }).inputValue(),
    );
    expect(movedTime).toBeLessThan(5.4);
    await editor.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(editor).toBeHidden();
    expect(
      (await exportRecords(page)).find(({ id }) => id === marker.id)?.region,
    ).toEqual({
      kind: 'time-point',
      timeSeconds: movedTime,
    });
    await expect(playbackSelection).toHaveText(playbackRange);
    expect(errors).toEqual([]);
  });
}

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} dedicated annotations page keeps the editor open after releasing a resize notch`, async ({
    page,
  }) => {
    const origin = await servePlayground(page, framework);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${origin}/annotations`);
    await expect(page.getByTestId('analysis-indicator')).toHaveAttribute(
      'data-status',
      'ready',
    );

    const id = 'urn:spectral:playground:annotation:glide';
    const editor = page.getByRole('form', { name: 'Annotation editor' });
    const region = overlay(page, 'spectrogram', id).locator(
      '[data-annotation-part="geometry"]',
    );
    await expect(region).toBeVisible();
    const width = await attribute(region, 'width');
    const position = await pressTarget(page, handle(page, 'spectrogram', 'time-max', id));
    await expect(editor).toBeVisible();
    // Pointer jitter within the drag threshold still counts as a handle click.
    await page.mouse.move(position.x + 1, position.y);
    await page.mouse.up();
    await expect(editor).toBeVisible();
    await expect(editor.getByLabel('End (s)', { exact: true })).toHaveValue('2.86');
    await expect.poll(() => attribute(region, 'width')).toBeCloseTo(width);

    // Saving the unchanged draft closes the editor normally.
    await editor.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(editor).toBeHidden();
    expect(
      (await exportRecords(page)).find((annotation) => annotation.id === id)?.region,
    ).toEqual({
      kind: 'time-frequency',
      timeSeconds: { min: 1.62, max: 2.86 },
      frequencyHz: { min: 2300, max: 4400 },
      channelIndex: 0,
    });
  });
}
