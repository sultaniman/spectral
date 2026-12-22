import type { PcmSignal } from '@spectral/core';
import type { SpectrogramAnalysisPlan } from '@spectral/workers';

export const defaultSpectrogramPlan = {
  output: 'power',
  stft: { fftSize: 1024, windowLength: 1024, hopSize: 256, window: 'hann-periodic', precision: 'float32' },
  decibels: { reference: 65536, floorDb: -80 },
} as const satisfies SpectrogramAnalysisPlan;

/** A short deterministic signal with harmonics, glides, and transients for inspecting frequency and time. */
export function createDemoPcm(): PcmSignal {
  const sampleRate = 24000;
  const duration = 6;
  const frameCount = sampleRate * duration;
  const samples = new Float32Array(frameCount);

  for (let frame = 0; frame < frameCount; frame++) {
    const time = frame / sampleRate;
    const noteTime = time % 1.5;
    const attack = Math.min(1, noteTime / 0.06);
    const release = Math.min(1, (1.5 - noteTime) / 0.18);
    const phase = 2 * Math.PI * (180 * time + 55 * time * time);
    const harmonics = Math.sin(phase) + 0.32 * Math.sin(phase * 2) + 0.15 * Math.sin(phase * 3);
    const glide = Math.sin(2 * Math.PI * (2200 * time - 110 * time * time));
    const pulse = Math.exp(-noteTime * 28) * Math.sin(2 * Math.PI * 3100 * time);
    const modulation = 0.66 + 0.34 * Math.sin(2 * Math.PI * 2 * time);

    samples[frame] = 0.48 * harmonics * attack * release * modulation + 0.09 * glide * release + 0.12 * pulse;
  }

  return {
    sampleRate,
    frameCount,
    sampleUnit: null,
    channelLabels: ['Mono'],
    precision: 'float32',
    channels: [samples],
  };
}
