/** Verify SVG waveform bars, redraw, and invalid-input handling. */

import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const origin = 'http://spectral.test';

test('renders waveform bars, redraws, and preserves the SVG on invalid input', async ({
  page,
}) => {
  await page.route(`${origin}/`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><script type="importmap">{"imports":{"@spectrals/core":"/core.js","@spectrals/annotations":"/annotations.js","@spectrals/visualization":"/visualization.js"}}</script>',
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
    const coreUrl = '/core.js';
    const visualizationUrl = '/visualization.js';
    const svgUrl = '/render-svg.js';
    const { waveformEnvelope } = (await import(
      coreUrl
    )) as typeof import('../../packages/core/src/index.js');
    const { createWaveformBars } = (await import(
      visualizationUrl
    )) as typeof import('../../packages/visualization/src/index.js');
    const { drawWaveform } = (await import(
      svgUrl
    )) as typeof import('../../packages/render-svg/src/index.js');
    const samples = new Float32Array([-1, 0.5, 0.25, -0.5]);
    const pcm = {
      precision: 'float32' as const,
      channels: [samples],
      frameCount: 4,
      sampleRate: 4,
      sampleUnit: null,
    };
    const envelope = waveformEnvelope(pcm, { bucketCount: 2 });
    const options = {
      envelope,
      timeSeconds: { min: 0, max: 1 },
      width: 100,
      height: 40,
      channelIndex: 0,
      amplitudeLimit: 1,
      borderRadius: 2,
    };
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.style.color = 'rgb(12, 34, 56)';
    document.body.append(svg);
    drawWaveform(svg, options);
    const actual = Array.from(svg.children, (element) =>
      ['x', 'y', 'width', 'height', 'rx'].map((name) =>
        Number(element.getAttribute(name)),
      ),
    );
    const expected = createWaveformBars(envelope, options).map((bar) => [
      bar.x,
      bar.y,
      bar.width,
      bar.height,
      bar.radius,
    ]);
    const fill = getComputedStyle(svg.firstElementChild!).fill;
    const viewBox = svg.getAttribute('viewBox');
    let threw = false;
    const before = svg.outerHTML;
    try {
      drawWaveform(svg, { ...options, amplitudeLimit: -1 });
    } catch {
      threw = true;
    }
    const unchanged = svg.outerHTML === before;
    drawWaveform(svg, { ...options, width: 0 });
    const zero = [svg.children.length, svg.getAttribute('viewBox')];
    drawWaveform(svg, options);
    const redrawn = svg.children.length;
    const empty = waveformEnvelope(pcm, { bucketCount: 2, startFrame: 0, endFrame: 0 });
    drawWaveform(svg, { ...options, envelope: empty });
    return {
      actual,
      expected,
      fill,
      viewBox,
      threw,
      unchanged,
      zero,
      redrawn,
      empty: svg.children.length,
    };
  });

  expect(result.actual).toEqual(result.expected);
  expect(result.actual).toHaveLength(2);
  expect(result.fill).toBe('rgb(12, 34, 56)');
  expect(result.viewBox).toBe('0 0 100 40');
  expect(result.threw).toBe(true);
  expect(result.unchanged).toBe(true);
  expect(result.zero).toEqual([0, '0 0 0 40']);
  expect(result.redrawn).toBe(2);
  expect(result.empty).toBe(0);
});
