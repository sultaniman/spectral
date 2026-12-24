/** Generate the deterministic sample recording, analysis plan and example annotations. */
import {
  createAnnotation,
  createTextualBody,
  type Annotation,
} from '@spectrals/annotations';
import type { SpectralController } from '@spectrals/controller';
import type { PcmSignal } from '@spectrals/core';
import type { SpectrogramAnalysisPlan } from '@spectrals/workers';

const windowLength = 1024;
const hopSize = windowLength / 4; // 75% overlap.
// A full-scale bin-centered sinusoid has magnitude windowLength / 4 with a periodic Hann window.
const fullScaleTonePower = (windowLength / 4) ** 2;
const spectrogramFloorDb = -80;

/** Shared transform settings for playground sample analysis. */
export const defaultSpectrogramPlan = {
  output: 'power',
  stft: {
    fftSize: windowLength,
    windowLength,
    hopSize,
    window: 'hann-periodic',
    precision: 'float32',
  },
  decibels: { reference: fullScaleTonePower, floorDb: spectrogramFloorDb },
} as const satisfies SpectrogramAnalysisPlan;

/** Provide examples of each annotation region on the harmonic study. */
function createDemoAnnotations(source: string): Annotation[] {
  return [
    createAnnotation({
      id: 'urn:spectral:playground:annotation:first-note',
      source,
      region: { kind: 'time-range', timeSeconds: { min: 0.14, max: 1.18 } },
      body: createTextualBody('First note', { purpose: 'tagging' }),
      color: '#EAB308',
    }),
    createAnnotation({
      id: 'urn:spectral:playground:annotation:glide',
      source,
      region: {
        kind: 'time-frequency',
        timeSeconds: { min: 1.62, max: 2.86 },
        frequencyHz: { min: 2300, max: 4400 },
        channelIndex: 0,
      },
      body: createTextualBody('Glide', { purpose: 'tagging' }),
      color: '#22D3EE',
    }),
    createAnnotation({
      id: 'urn:spectral:playground:annotation:onset',
      source,
      region: { kind: 'time-point', timeSeconds: 3 },
      body: createTextualBody('Onset', { purpose: 'tagging' }),
      color: '#F472B6',
    }),
    createAnnotation({
      id: 'urn:spectral:playground:annotation:upper-band',
      source,
      region: { kind: 'frequency-range', frequencyHz: { min: 6200, max: 7300 } },
      body: createTextualBody('Upper band', { purpose: 'tagging' }),
      color: '#A78BFA',
    }),
  ];
}

/** Install the sample annotations and activate their time-frequency example. */
export function applyDemoAnnotations(
  controller: SpectralController,
  sourceId: string,
): void {
  const annotations = createDemoAnnotations(sourceId);
  controller.setAnnotations(annotations);
  controller.setActiveAnnotation(
    annotations.find(({ region }) => region.kind === 'time-frequency')?.id,
  );
}

/** A short deterministic stereo study with harmonics, glides and transients. */
export function createDemoPcm(): PcmSignal {
  const sampleRate = 24000;
  const duration = 6;
  const frameCount = sampleRate * duration;
  const left = new Float32Array(frameCount);
  const right = new Float32Array(frameCount);
  let noiseState = 17;

  for (let frame = 0; frame < frameCount; frame++) {
    const time = frame / sampleRate;
    const note = Math.floor(time / 1.5);
    const noteTime = time % 1.5;
    const attack = Math.min(1, noteTime / 0.035);
    const release = Math.min(1, (1.5 - noteTime) / 0.22);
    const fundamental = [220, 330, 470, 260][note];
    const sweep = [135, -72, 90, 180][note];
    const phase = 2 * Math.PI * (fundamental * noteTime + sweep * noteTime * noteTime);
    const harmonics =
      Math.sin(phase) +
      0.35 * Math.sin(phase * 2) +
      0.18 * Math.sin(phase * 3) +
      0.11 * Math.sin(phase * 5) +
      0.055 * Math.sin(phase * 7);
    const glide = Math.sin(
      2 * Math.PI * ((5000 - note * 700) * noteTime - 700 * noteTime * noteTime),
    );
    const pulse = Math.exp(-noteTime * 42);
    noiseState = (Math.imul(noiseState, 1664525) + 1013904223) >>> 0;
    const noise = (noiseState / 0xffffffff) * 2 - 1;
    const modulation =
      0.72 + 0.28 * Math.sin(2 * Math.PI * (1.2 + note * 0.4) * noteTime);
    const envelope = attack * release * modulation;

    left[frame] =
      0.42 * harmonics * envelope +
      0.09 * glide * attack * release +
      0.12 * noise * pulse;
    right[frame] =
      0.33 * harmonics * envelope +
      0.075 *
        Math.sin(2 * Math.PI * (1700 * noteTime + 880 * noteTime * noteTime)) *
        attack *
        release +
      0.055 * Math.sin(phase * 4) * envelope +
      0.08 * noise * pulse;
  }

  return {
    sampleRate,
    frameCount,
    sampleUnit: null,
    channelLabels: ['Left', 'Right'],
    precision: 'float32',
    channels: [left, right],
  };
}
