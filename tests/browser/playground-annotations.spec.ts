/** Exercise persistent annotation editing and local interchange in both playgrounds. */

import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  exportWebAnnotation,
  importWebAnnotationCollection,
  type JsonObject,
} from '../../packages/annotations/src/index.js';
import { audioFile, openWorkspace, servePlayground } from './fixtures/playgrounds.js';

async function uploadAnnotations(page: Page, document: unknown) {
  await page.getByLabel('Import annotations', { exact: true }).setInputFiles({
    name: 'annotations.jsonld',
    mimeType: 'application/ld+json',
    buffer: Buffer.from(JSON.stringify(document)),
  });
}

async function downloadCollection(page: Page): Promise<JsonObject> {
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.jsonld$/);
  return JSON.parse(await readFile(await download.path(), 'utf8'));
}

async function expectPopoverInView(page: Page) {
  const content = page.locator('.annotation-popover-content');
  await expect(content).toBeVisible();
  await expect
    .poll(async () => {
      const box = await content.boundingBox();
      const viewport = page.viewportSize()!;
      return box
        ? Math.max(
            0,
            -box.x,
            -box.y,
            box.x + box.width - viewport.width,
            box.y + box.height - viewport.height,
          )
        : Infinity;
    })
    .toBeLessThanOrEqual(1);
}

async function expectPopoverNearSelection(page: Page, geometry: Locator) {
  await expect
    .poll(async () => {
      const target = await geometry.boundingBox();
      const popover = await page.locator('.annotation-popover-content').boundingBox();
      if (!target || !popover) return Infinity;

      const xGap = Math.max(
        0,
        target.x - popover.x - popover.width,
        popover.x - target.x - target.width,
      );
      const yGap = Math.max(
        0,
        target.y - popover.y - popover.height,
        popover.y - target.y - target.height,
      );
      return Math.hypot(xGap, yGap);
    })
    .toBeLessThan(35);
}

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} annotation editor keeps drafts separate from selections and renders all region types`, async ({
    page,
  }) => {
    const errors = await openWorkspace(page, framework);
    const panel = page.getByRole('region', { name: 'Annotations', exact: true });
    const editor = page.getByRole('form', { name: 'Annotation editor' });
    const annotate = page.getByRole('button', {
      name: 'Annotate selection',
      exact: true,
    });
    const edit = panel.getByRole('button', { name: 'Edit selected' });
    const add = panel.getByRole('button', { name: 'Add', exact: true });
    const heading = panel.getByRole('heading', { name: /Annotations/ });
    const selection = page.getByTestId('selection-readout');
    const viewport = page.getByTestId('viewport-readout');
    const canvas = page.locator('.spectral-spectrogram-canvas').first();
    const playback = page.getByRole('slider', { name: 'Playback position' });
    const theme = page.getByRole('combobox', { name: 'Theme', exact: true });

    await expect(heading).toHaveText('Annotations (0)');
    await expect(annotate).toBeDisabled();
    await expect(edit).toBeDisabled();
    await expect(canvas).toBeVisible();
    const plot = (await canvas.boundingBox())!;
    await page.mouse.move(plot.x + plot.width * 0.25, plot.y + plot.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(plot.x + plot.width * 0.55, plot.y + plot.height * 0.65, {
      steps: 5,
    });
    await page.mouse.up();
    await expect(selection).toContainText('Hz');
    await expect(annotate).toBeEnabled();
    const selected = await selection.innerText();
    const playbackPosition = await playback.getAttribute('aria-valuenow');
    const initialViewport = await viewport.innerText();

    await annotate.click();
    await expect(editor).toBeVisible();
    await expect(editor.getByRole('combobox', { name: 'Type', exact: true })).toHaveValue(
      'time-frequency',
    );
    await expectPopoverInView(page);
    await expectPopoverNearSelection(
      page,
      page.locator('.spectrogram-host [data-layer="selections"] rect').first(),
    );
    await editor.getByLabel('Label', { exact: true }).fill('Bird call');
    await editor.getByRole('button', { name: 'Cyan', exact: true }).click();
    await expect(
      editor.getByRole('button', { name: 'Cyan', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(heading).toHaveText('Annotations (0)');
    await expect(viewport).toHaveText(initialViewport);
    await expect(selection).toHaveText(selected);
    await editor.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(editor).toBeHidden();
    await expect(heading).toHaveText('Annotations (1)');

    const bird = panel.getByRole('button', { name: /^Bird call/ });
    await bird.click();
    await expect(bird).toHaveAttribute('aria-pressed', 'true');
    const birdOverlays = page
      .locator('[data-annotation-id]')
      .filter({ hasText: 'Bird call' });
    await expect(birdOverlays).toHaveCount(2);
    await expect(birdOverlays.and(page.locator('[data-active]'))).toHaveCount(2);
    const overlayRegion = birdOverlays
      .first()
      .locator('[data-annotation-part="geometry"]');
    await expect(overlayRegion).toHaveCSS('fill', 'rgb(34, 211, 238)');
    const labelBacking = birdOverlays
      .first()
      .locator('[data-annotation-part="label-background"]');
    await expect(labelBacking).toHaveCSS('fill-opacity', '1');
    const darkShade = await labelBacking.evaluate(
      (element) => getComputedStyle(element).fill,
    );
    await theme.selectOption('light');
    await expect(labelBacking).not.toHaveCSS('fill', darkShade);

    await edit.click();
    await expect(editor.getByLabel('Label', { exact: true })).toHaveValue('Bird call');
    await editor.getByLabel('End (s)', { exact: true }).fill('0');
    await editor.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(editor.getByRole('alert')).toBeVisible();
    await expect(heading).toHaveText('Annotations (1)');
    await editor.getByLabel('Start (s)', { exact: true }).fill('1');
    await editor.getByLabel('End (s)', { exact: true }).fill('2');
    await editor.getByLabel('Min (Hz)', { exact: true }).fill('100');
    await editor.getByLabel('Max (Hz)', { exact: true }).fill('1000');
    await editor.getByLabel('Label', { exact: true }).fill('Edited bird');
    await editor.getByRole('button', { name: 'Rose', exact: true }).click();
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await expect(viewport).not.toHaveText(initialViewport);
    await expect(editor.getByLabel('Label', { exact: true })).toHaveValue('Edited bird');
    await expectPopoverInView(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await expectPopoverInView(page);
    await expect(editor.getByLabel('Label', { exact: true })).toHaveValue('Edited bird');
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(390);
    await page.setViewportSize({ width: 1280, height: 900 });
    await expectPopoverInView(page);
    await editor.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(
      panel.getByRole('button', { name: /^Edited bird.*1\.00–2\.00 s.*100–1000 Hz/ }),
    ).toBeVisible();
    await expect(selection).toHaveText(selected);
    await page.getByRole('button', { name: 'Fit view' }).click();

    await edit.click();
    await editor.getByLabel('Label', { exact: true }).fill('Unsaved text');
    if (framework === 'solid') {
      const outsideControl = page.getByRole('button', { name: 'Zoom in', exact: true });
      await outsideControl.focus();
      await expect(outsideControl).toBeFocused();
      await expect(editor).toBeVisible();
      await page.keyboard.press('Escape');
    } else {
      await editor.getByLabel('Label', { exact: true }).press('Escape');
    }
    await expect(editor).toBeHidden();
    await expect(edit).toBeFocused();
    await expect(panel.getByRole('button', { name: /^Edited bird/ })).toBeVisible();
    await expect(panel.getByRole('button', { name: /^Unsaved text/ })).toHaveCount(0);

    for (const [kind, label] of [
      ['time-point', 'Marker'],
      ['time-range', 'Time span'],
      ['frequency-range', 'Frequency band'],
    ] as const) {
      await add.click();
      await editor
        .getByRole('combobox', { name: 'Type', exact: true })
        .selectOption(kind);
      await editor.getByLabel('Label', { exact: true }).fill(label);
      if (kind === 'time-point') {
        await editor.getByLabel('Time (s)', { exact: true }).fill('0.5');
      } else if (kind === 'time-range') {
        await editor.getByLabel('Start (s)', { exact: true }).fill('0.2');
        await editor.getByLabel('End (s)', { exact: true }).fill('0.8');
      } else {
        await editor.getByLabel('Min (Hz)', { exact: true }).fill('200');
        await editor.getByLabel('Max (Hz)', { exact: true }).fill('800');
      }
      await editor.getByRole('button', { name: 'Create', exact: true }).click();
      await expect(editor).toBeHidden();
      await expect(
        panel.getByRole('button', { name: new RegExp(`^${label}`) }),
      ).toBeVisible();
      await expect(selection).toHaveText(selected);
    }
    await expect(heading).toHaveText('Annotations (4)');
    await expect(
      page
        .locator('[data-annotation-id]')
        .filter({ hasText: 'Marker' })
        .locator('line[data-annotation-part="geometry"]'),
    ).toHaveCount(2);
    await expect(
      page
        .locator('.spectrogram-host [data-annotation-id]')
        .filter({ hasText: 'Frequency band' }),
    ).toHaveCount(1);
    await expect(
      page
        .locator('.waveform-host [data-annotation-id]')
        .filter({ hasText: 'Frequency band' }),
    ).toHaveCount(0);

    await page.getByRole('combobox', { name: 'Frequency scale' }).selectOption('log');
    await page.getByRole('button', { name: 'Compare channels' }).click();
    const frequencyBands = page
      .locator('.spectrogram-host [data-annotation-id]')
      .filter({ hasText: 'Frequency band' });
    await expect(frequencyBands).toHaveCount(2);
    await panel.getByRole('button', { name: /^Frequency band/ }).click();
    await edit.click();
    await editor
      .getByRole('combobox', { name: 'Channel', exact: true })
      .selectOption('1');
    await editor.getByLabel('Custom color', { exact: true }).fill('#123456');
    await expect(editor).toContainText('#123456');
    await expectPopoverInView(page);
    await editor.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(frequencyBands).toHaveCount(1);
    await expect(frequencyBands.locator('[data-annotation-part="geometry"]')).toHaveCSS(
      'fill',
      'rgb(18, 52, 86)',
    );
    await expect(selection).toHaveText(selected);
    await page.getByRole('button', { name: 'Single view' }).click();

    await panel.getByRole('button', { name: /^Marker/ }).click();
    await page.getByRole('button', { name: 'Zoom to selection' }).click();
    const markerOverlays = page
      .locator('[data-annotation-id]')
      .filter({ hasText: 'Marker' });
    await expect(markerOverlays).toHaveCount(0);
    await edit.click();
    await expectPopoverInView(page);
    await editor.getByRole('button', { name: 'Reveal' }).click();
    await expect(markerOverlays).toHaveCount(2);
    await expect(selection).toHaveText(selected);
    await editor.getByRole('button', { name: 'Cancel' }).click();
    await expect(editor).toBeHidden();
    await edit.click();
    await editor.getByRole('button', { name: 'Delete' }).click();
    await expect(editor).toBeHidden();
    await expect(heading).toHaveText('Annotations (3)');
    await expect(panel.getByRole('button', { name: /^Marker/ })).toHaveCount(0);
    await expect(selection).toHaveText(selected);
    await expect(playback).toHaveAttribute('aria-valuenow', playbackPosition!);
    expect(errors).toEqual([]);
  });

  test(`${framework} annotation import/export preserves legacy records and local recording identity`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1280, height: 900 });
    const origin = await servePlayground(page, framework, true);
    await page.goto(`${origin}/`);
    const status = page.getByTestId('analysis-status');
    await expect(status).toContainText('ready');
    const panel = page.getByRole('region', { name: 'Annotations', exact: true });
    const editor = page.getByRole('form', { name: 'Annotation editor' });
    const heading = panel.getByRole('heading', { name: /Annotations/ });
    const buffer = audioFile({ frames: 24000, channels: 2 });
    const open = async (name: string) => {
      await page
        .getByLabel('Open audio', { exact: true })
        .setInputFiles({ name, mimeType: 'audio/wav', buffer });
      await expect(page.locator('.studio-header strong')).toHaveText(name);
      await expect(status).toContainText('ready');
    };

    await open('tone.wav');
    expect(await page.evaluate(() => !!crypto.subtle)).toBe(true);
    await panel.getByRole('button', { name: 'Add', exact: true }).click();
    await editor
      .getByRole('combobox', { name: 'Type', exact: true })
      .selectOption('time-point');
    await editor.getByLabel('Time (s)', { exact: true }).fill('0.5');
    await editor.getByLabel('Label', { exact: true }).fill('Local cue');
    await editor.getByRole('button', { name: 'Cyan' }).click();
    await editor.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(heading).toHaveText('Annotations (1)');
    const exported = await downloadCollection(page);
    const annotation =
      importWebAnnotationCollection(exported).firstPage!.annotations[0].annotation!;
    expect(annotation.source).toMatch(/^urn:spectral:playground:sha256:[0-9a-f]{64}$/);
    expect(annotation.color).toBe('#22D3EE');

    await page.reload();
    await expect(status).toContainText('ready');
    await open('renamed-tone.wav');
    await uploadAnnotations(page, exported);
    await expect(panel.getByRole('button', { name: /^Local cue/ })).toBeVisible();
    await expect(heading).toHaveText('Annotations (1)');

    const legacy = {
      ...exportWebAnnotation({
        ...annotation,
        id: 'urn:annotation:legacy',
        body: { type: 'TextualBody', value: 'Legacy cue' },
      }),
      '@context': [
        'http://www.w3.org/ns/anno.jsonld',
        {
          spectral:
            'https://github.com/sultaniman/spectral/blob/main/docs/specs/annotation-vocabulary.md#',
        },
      ],
      creator: { id: 'urn:author:1' },
      stylesheet: { type: 'CssStylesheet', value: '.cue { color: red }' },
    };
    const foreign = exportWebAnnotation({
      ...annotation,
      id: 'urn:annotation:foreign',
      source: 'urn:other:recording',
    });
    const opaque = {
      ...legacy,
      id: 'urn:annotation:opaque',
      '@context': 'https://example.org/unknown-context',
    };
    const legacyItem = { ...legacy };
    const legacyPage = {
      '@context': legacy['@context'],
      id: 'urn:page:legacy',
      type: 'AnnotationPage',
      items: [legacyItem, exportWebAnnotation(annotation), foreign, opaque],
    };
    await uploadAnnotations(page, legacyPage);
    await expect(heading).toHaveText('Annotations (2)');
    await expect(
      page.getByText(
        'Imported 1. Skipped 1 duplicate, 1 different source, 1 unsupported.',
      ),
    ).toBeVisible();
    const originals = page.getByText(/Original imported documents/);
    await expect(originals).toBeVisible();
    await originals.click();
    const originalDownload = page.waitForEvent('download');
    await page
      .getByRole('button', { name: /Download annotations.jsonld \(unsupported\)/ })
      .click();
    const original = JSON.parse(
      await readFile(await (await originalDownload).path(), 'utf8'),
    );
    expect(original.id).toBe(opaque.id);
    expect(original.creator).toEqual(legacy.creator);
    expect(original['@context']).toContain(opaque['@context']);
    await originals.click();
    const preserved = await downloadCollection(page);
    const imported = importWebAnnotationCollection(preserved).firstPage!.annotations;
    expect(imported.map((item) => item.annotation?.id)).toEqual([
      annotation.id,
      'urn:annotation:legacy',
    ]);
    expect(imported[1].document.creator).toEqual(legacy.creator);
    expect(imported[1].document.stylesheet).toEqual(legacy.stylesheet);

    await panel.getByRole('button', { name: /^Legacy cue/ }).click();
    await panel.getByRole('button', { name: 'Edit selected' }).click();
    await editor.getByLabel('Label', { exact: true }).fill('Modern cue');
    await editor.getByRole('button', { name: 'Theme default' }).click();
    await editor.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(
      page.getByText(/Edited imports export as canonical JSON-LD/),
    ).toBeVisible();
    const canonical = importWebAnnotationCollection(await downloadCollection(page))
      .firstPage!.annotations[1];
    expect(canonical.annotation?.body).toEqual({
      type: 'TextualBody',
      value: 'Modern cue',
    });
    expect(canonical.annotation).not.toHaveProperty('color');
    expect(canonical.document).not.toHaveProperty('creator');

    // A canceled replacement preserves the collection; a confirmed replacement clears it.
    page.once('dialog', (dialog) => dialog.dismiss());
    await page.getByRole('button', { name: 'Load sample' }).click();
    await expect(heading).toHaveText('Annotations (2)');
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Load sample' }).click();
    await expect(heading).toHaveText('Annotations (0)');
    await expect(status).toContainText('ready');
    expect(errors).toEqual([]);
  });
}

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} annotated route guards changed drafts on navigation and leaves seeded annotations alone`, async ({
    page,
  }) => {
    const errors = await openWorkspace(page, framework);
    const panel = page.getByRole('region', { name: 'Annotations', exact: true });
    const editor = page.getByRole('form', { name: 'Annotation editor' });
    const annotationsLink = page.getByRole('link', { name: 'Annotations', exact: true });
    const analysisLink = page.getByRole('link', { name: 'Analysis', exact: true });

    await annotationsLink.click();
    await expect(panel.getByRole('heading', { name: /Annotations/ })).toHaveText(
      'Annotations (4)',
    );
    await analysisLink.click();
    await annotationsLink.click();

    await panel.getByRole('button', { name: /^First note/ }).click();
    await panel.getByRole('button', { name: 'Edit selected', exact: true }).click();
    await editor.getByLabel('Label', { exact: true }).fill('Committed cue');
    await editor.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(panel.getByRole('button', { name: /^Committed cue/ })).toBeVisible();

    page.once('dialog', (dialog) => dialog.dismiss());
    await analysisLink.click();
    await expect(annotationsLink).toHaveAttribute('aria-current', 'page');
    await expect(panel.getByRole('button', { name: /^Committed cue/ })).toBeVisible();

    page.once('dialog', (dialog) => dialog.accept());
    await analysisLink.click();
    await expect(analysisLink).toHaveAttribute('aria-current', 'page');
    expect(errors).toEqual([]);
  });
}

test.describe('touch annotation controls', () => {
  test.use({ hasTouch: true });

  for (const framework of ['react', 'solid'] as const) {
    test(`${framework} annotation popover remains usable on a narrow touch screen`, async ({
      page,
    }) => {
      const errors = await openWorkspace(page, framework);
      await page.setViewportSize({ width: 390, height: 844 });
      const panel = page.getByRole('region', { name: 'Annotations', exact: true });
      const editor = page.getByRole('form', { name: 'Annotation editor' });
      await panel.getByRole('button', { name: 'Add', exact: true }).tap();
      await expectPopoverInView(page);
      await editor.getByLabel('Label', { exact: true }).fill('Touch cue');
      await editor.getByLabel('Time (s)', { exact: true }).fill('0.5');
      await editor.getByRole('button', { name: 'Amber', exact: true }).tap();
      await editor.getByRole('button', { name: 'Create', exact: true }).tap();
      await expect(editor).toBeHidden();
      await expect(panel.getByRole('button', { name: /^Touch cue/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(page.getByTestId('selection-readout')).toHaveText('—');
      expect(errors).toEqual([]);
    });
  }
});
