/** Verify SVG axis ticks, label placement, redraw behavior, and unrelated node preservation. */

import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const origin = 'http://spectral.test';

test('draws aligned axes and preserves other SVG content on redraw and invalid input', async ({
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
    const { powerSpectrogram, stft, waveformEnvelope } = (await import(
      coreUrl
    )) as typeof import('../../packages/core/src/index.js');
    const {
      createLinearScale,
      createTimeTicks,
      createFrequencyTicks,
      createAmplitudeTicks,
      createSpectrogramModel,
      createViewportModel,
    } = (await import(
      visualizationUrl
    )) as typeof import('../../packages/visualization/src/index.js');
    const { drawAxis, drawWaveform } = (await import(
      svgUrl
    )) as typeof import('../../packages/render-svg/src/index.js');

    const pcm = {
      precision: 'float32' as const,
      channels: [new Float32Array(100).fill(0.5)],
      frameCount: 100,
      sampleRate: 10,
      sampleUnit: null,
    };
    const result = powerSpectrogram(
      stft(pcm, {
        fftSize: 4,
        windowLength: 4,
        hopSize: 2,
        window: 'rectangular',
        precision: 'float32',
      }),
    );
    const model = createViewportModel(createSpectrogramModel(result), {
      frequencyScale: 'linear',
    });
    if (!model) throw new Error('Expected a nonempty viewport');

    const timePosition = { start: 0, end: 100 };
    const verticalPosition = { start: 100, end: 0 };
    const scales = model.scales(model.bounds, {
      time: timePosition,
      frequency: verticalPosition,
    });
    const waveformTime = createLinearScale(model.bounds.timeSeconds, timePosition);
    const ns = 'http://www.w3.org/2000/svg';
    const waveform = document.createElementNS(ns, 'svg');
    const envelope = waveformEnvelope(pcm, { bucketCount: 4 });
    drawWaveform(waveform, {
      envelope,
      timeSeconds: waveformTime.domain,
      width: 100,
      height: 100,
      channelIndex: 0,
      amplitudeLimit: 1,
    });
    const waveformBar = waveform.firstElementChild;

    const svg = document.createElementNS(ns, 'svg');
    svg.style.color = 'rgb(12, 34, 56)';
    const sibling = document.createElementNS(ns, 'rect');
    const a = document.createElementNS(ns, 'g');
    const b = document.createElementNS(ns, 'g');
    svg.append(sibling, a, b);
    document.body.append(waveform, svg);
    const tickOptions = { minSpacing: 20 };
    const spectrogramTimeTicks = createTimeTicks(scales.time, tickOptions);
    const waveformTimeTicks = createTimeTicks(waveformTime, tickOptions);
    drawAxis(a, {
      range: scales.time.range,
      ticks: spectrogramTimeTicks,
      side: 'bottom',
      offset: 40,
    });
    drawAxis(b, {
      range: waveformTime.range,
      ticks: waveformTimeTicks,
      side: 'top',
      offset: 0,
    });
    const positions = (group: SVGGElement) =>
      Array.from(group.querySelectorAll('text'), (el) => el.getAttribute('x'));
    const aligned = [positions(a), positions(b)];
    const baseline = a.firstElementChild!.outerHTML;
    const color = [
      getComputedStyle(a.firstElementChild!).stroke,
      getComputedStyle(a.querySelector('text')!).fill,
    ];
    const before = a.innerHTML;
    let threw = false;
    try {
      drawAxis(a, {
        range: scales.time.range,
        ticks: [{ value: 1, position: Infinity, label: 'bad' }],
        side: 'bottom',
        offset: 40,
      });
    } catch {
      threw = true;
    }
    const unchanged = a.innerHTML === before;
    const frequency = createFrequencyTicks(scales.frequency, model.frequencyScale);
    drawAxis(a, {
      range: scales.frequency.range,
      ticks: frequency,
      side: 'left',
      offset: 10,
    });
    const frequencyPositions = Array.from(a.querySelectorAll('text'), (el) =>
      Number(el.getAttribute('y')),
    );
    const amplitudeScale = createLinearScale({ min: -1, max: 1 }, { start: 100, end: 0 });
    const amplitude = createAmplitudeTicks(amplitudeScale);
    drawAxis(b, {
      range: amplitudeScale.range,
      ticks: amplitude,
      side: 'right',
      offset: 120,
    });
    const amplitudePositions = Array.from(b.querySelectorAll('text'), (el) =>
      Number(el.getAttribute('y')),
    );
    return {
      aligned,
      baseline,
      color,
      threw,
      unchanged,
      frequencyPositions,
      expectedFrequency: frequency.map((t) => t.position),
      amplitudePositions,
      expectedAmplitude: amplitude.map((t) => t.position),
      siblings: svg.children.length,
      preserved: svg.firstElementChild === sibling,
      preservedWaveform:
        waveformBar !== null &&
        waveform.firstElementChild === waveformBar &&
        waveform.children.length === 4,
    };
  });
  expect(result.aligned[0]).toEqual(result.aligned[1]);
  expect(result.aligned[0].length).toBeGreaterThan(2);
  expect(result.baseline).toContain('x1="0" y1="40" x2="100" y2="40"');
  expect(result.color).toEqual(['rgb(12, 34, 56)', 'rgb(12, 34, 56)']);
  expect(result.threw && result.unchanged && result.preserved).toBe(true);
  expect(result.siblings).toBe(3);
  expect(result.preservedWaveform).toBe(true);
  expect(result.frequencyPositions).toEqual(result.expectedFrequency);
  expect(result.amplitudePositions).toEqual(result.expectedAmplitude);
});
