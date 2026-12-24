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
    <script type="importmap">{"imports":{"@spectrals/core":"/core.js","@spectrals/annotations":"/annotations.js","@spectrals/visualization":"/visualization.js"}}</script>
    <svg width="200" height="100"><g id="spectrum"/><g id="other"/><g id="invalid"/></svg>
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
      color: '#22d3ee',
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
      activeAnnotationId: region.id,
      scales: {
        time: createLinearScale(timeSeconds, { start: 0, end: 200 }),
        frequency: createFrequencyScale({ min: 0, max: 1000 }, vertical, 'linear'),
      },
      vertical,
    };
    const waveform = {
      source,
      channelIndex: 0,
      activeAnnotationId: region.id,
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

    drawAnnotations(window.document.querySelector<SVGGElement>('#invalid')!, [
      {
        kind: 'region',
        id: 'invalid',
        rect: { x: 10, y: 10, width: 10, height: 10 },
        color: 'url(#other)',
      },
    ]);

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
  const spectrumRegion = page.locator('#spectrum rect[data-annotation-part="geometry"]');
  const waveformRegion = page.locator('#waveform rect[data-annotation-part="geometry"]');
  await expect(spectrumRegion).toHaveAttribute('x', '50');
  await expect(spectrumRegion).toHaveAttribute('height', '50');
  await expect(waveformRegion).toHaveAttribute('x', '100');
  await expect(waveformRegion).toHaveAttribute('height', '100');
  await expect(page.locator('#spectrum line')).toHaveAttribute('x1', '125');
  await expect(page.locator('#waveform line')).toHaveAttribute('x1', '250');
  await expect(page.locator('#spectrum text').first()).toHaveText('<voiced>');
  await expect(page.locator('#spectrum voiced')).toHaveCount(0);
  await expect(page.locator('#other')).toBeEmpty();
  await expect(page.locator('#invalid rect')).toHaveCSS('fill', 'rgb(0, 0, 0)');
  await expect(spectrumRegion).toHaveCSS('stroke-width', '3px');
  await expect(waveformRegion).toHaveCSS('stroke-width', '3px');
  await expect(spectrumRegion).toHaveCSS('fill', 'rgb(34, 211, 238)');
  await expect(spectrumRegion).toHaveCSS('fill-opacity', '0.12');
  await expect(page.locator('#spectrum line')).toHaveCSS('stroke-width', '1px');

  const inspectLabels = () =>
    page.locator('[data-annotation-id]:has(text)').evaluateAll((items) => {
      const luminance = (color: string) => {
        const channels = color
          .match(/\d+/g)!
          .slice(0, 3)
          .map((value) => {
            const channel = Number(value) / 255;
            return channel <= 0.04045
              ? channel / 12.92
              : ((channel + 0.055) / 1.055) ** 2.4;
          });
        return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
      };
      return items.map((item) => {
        const text = item.querySelector<SVGTextElement>('text')!;
        const background = item.querySelector<SVGRectElement>(
          '[data-annotation-part="label-background"]',
        )!;
        const geometry = item.querySelector<SVGGraphicsElement>(
          '[data-annotation-part="geometry"]',
        )!;
        const foreground = getComputedStyle(text).fill;
        const backing = getComputedStyle(background).fill;
        const border = getComputedStyle(geometry).stroke;
        const opacity = getComputedStyle(background).fillOpacity;
        const [dark, light] = [luminance(foreground), luminance(backing)].sort(
          (a, b) => a - b,
        );
        const labelBox = background.getBBox();
        const textBox = text.getBBox();
        const regionBox = geometry.getBBox();
        return {
          backing,
          border,
          opacity,
          contrast: (light + 0.05) / (dark + 0.05),
          padding: labelBox.width - textBox.width,
          paddingX: textBox.x - labelBox.x,
          paddingY: textBox.y - labelBox.y,
          gapX: labelBox.x - regionBox.x,
          gapY: labelBox.y - regionBox.y,
          pointerEvents: getComputedStyle(text).pointerEvents,
        };
      });
    });

  const lightLabels = await inspectLabels();
  for (const label of lightLabels) {
    expect(label.backing).toBe(label.border);
    expect(label.opacity).toBe('1');
    expect(label.contrast).toBeGreaterThanOrEqual(4.5);
    expect(label.padding).toBeCloseTo(6);
    expect(label.paddingX).toBeCloseTo(3);
    expect(label.paddingY).toBeCloseTo(3);
    expect(label.gapX).toBeCloseTo(0);
    expect(label.gapY).toBeCloseTo(0);
    expect(label.pointerEvents).toBe('none');
  }

  await page.evaluate(() => {
    document.documentElement.style.colorScheme = 'dark';
    document.documentElement.style.color = '#fff';
  });
  const darkLabels = await inspectLabels();
  for (const label of darkLabels) {
    expect(label.backing).toBe(label.border);
    expect(label.contrast).toBeGreaterThanOrEqual(4.5);
  }
  expect(darkLabels[0].border).not.toBe(lightLabels[0].border);

  await page.addStyleTag({
    content: '#spectrum { --spectral-annotation-opacity: 0.2; }',
  });
  await expect(spectrumRegion).toHaveCSS('fill-opacity', '0.2');
});
