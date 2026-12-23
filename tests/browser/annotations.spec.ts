/** Verify annotation interchange and source-linked overlays in synchronized browser plots. */

import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const origin = 'http://spectral.test';

test('round-trips an annotation collection and draws synchronized persistent overlays', async ({
  page,
}) => {
  await page.route(`${origin}/`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html>
    <script type="importmap">{"imports":{"@spectral/core":"/core.js","@spectral/visualization":"/visualization.js"}}</script>
    <svg width="200" height="100"><g id="spectrum"/><g id="other"/></svg>
    <svg width="400" height="100"><g id="waveform"/></svg>`,
    }),
  );

  for (const name of ['core', 'annotations', 'visualization', 'render-svg']) {
    const path = fileURLToPath(
      new URL(`../../packages/${name}/dist/index.js`, import.meta.url),
    );
    await page.route(`${origin}/${name}.js`, (route) =>
      route.fulfill({ contentType: 'text/javascript', path }),
    );
  }

  await page.goto(`${origin}/`);
  const result = await page.evaluate(async () => {
    const annotationUrl = '/annotations.js';
    const visualizationUrl = '/visualization.js';
    const svgUrl = '/render-svg.js';
    const {
      createAnnotation,
      createTextualBody,
      annotationRegionFromSelection,
      exportWebAnnotationCollection,
      importWebAnnotationCollection,
    } = (await import(
      annotationUrl
    )) as typeof import('../../packages/annotations/src/index.js');
    const {
      createLinearScale,
      createFrequencyScale,
      createSelection,
      projectAnnotation,
    } = (await import(
      visualizationUrl
    )) as typeof import('../../packages/visualization/src/index.js');
    const { drawAnnotations } = (await import(
      svgUrl
    )) as typeof import('../../packages/render-svg/src/index.js');
    const source = 'https://example.org/audio.wav';
    const selection = createSelection(
      { timeSeconds: 0.5, frequencyHz: 750 },
      { timeSeconds: 1.5, frequencyHz: 250 },
      'time-frequency',
    )!;
    const region = createAnnotation({
      source,
      region: annotationRegionFromSelection(selection, 0),
      body: createTextualBody('<voiced>'),
      motivation: 'tagging',
    });
    const marker = createAnnotation({
      source,
      region: { kind: 'time-point', timeSeconds: 1.25 },
      body: createTextualBody('boundary'),
    });
    const document = exportWebAnnotationCollection({
      id: 'urn:collection:fixture',
      pageId: 'urn:page:fixture',
      items: [region, marker],
    });
    const imported = importWebAnnotationCollection(JSON.parse(JSON.stringify(document)));
    const annotations = imported.firstPage!.annotations.map((item) => item.annotation!);

    const timeSeconds = { min: 0, max: 2 };
    const vertical = { start: 100, end: 0 };
    const spectrum = {
      source,
      channelIndex: 0,
      scales: {
        time: createLinearScale(timeSeconds, { start: 0, end: 200 }),
        frequency: createFrequencyScale({ min: 0, max: 1000 }, vertical, 'linear'),
      },
      vertical,
    };
    const waveform = {
      source,
      channelIndex: 0,
      scales: { time: createLinearScale(timeSeconds, { start: 0, end: 400 }) },
      vertical,
    };
    for (const [view, selector] of [
      [spectrum, '#spectrum'],
      [waveform, '#waveform'],
    ] as const) {
      const projections = annotations.flatMap((annotation) => {
        const projected = projectAnnotation(annotation, view);
        return projected ? [projected] : [];
      });
      drawAnnotations(window.document.querySelector<SVGGElement>(selector)!, projections);
    }

    return {
      regionId: region.id,
      markerId: marker.id,
      roundTrip:
        JSON.stringify(exportWebAnnotationCollection(imported)) ===
        JSON.stringify(document),
      restored: annotations.map((item) => item.id),
    };
  });

  expect(result.roundTrip).toBe(true);
  expect(result.restored).toEqual([result.regionId, result.markerId]);
  await expect(page.locator('#spectrum rect')).toHaveAttribute('x', '50');
  await expect(page.locator('#spectrum rect')).toHaveAttribute('height', '50');
  await expect(page.locator('#waveform rect')).toHaveAttribute('x', '100');
  await expect(page.locator('#waveform rect')).toHaveAttribute('height', '100');
  await expect(page.locator('#spectrum line')).toHaveAttribute('x1', '125');
  await expect(page.locator('#waveform line')).toHaveAttribute('x1', '250');
  await expect(page.locator('#spectrum text').first()).toHaveText('<voiced>');
  await expect(page.locator('#spectrum voiced')).toHaveCount(0);
  await expect(page.locator('#other')).toBeEmpty();
});
