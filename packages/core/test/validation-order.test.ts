import { describe, expect, it } from 'vitest';
import {
  decibelSpectrogram,
  melSpectrogram,
  mfcc,
  powerSpectrogram,
  rmsEnergy,
  spectralRolloff,
  stft,
} from '../src/index.js';

const pcm = {
  channels: [new Float64Array([1, 0, 0, 0])],
  sampleRate: 8,
  precision: 'float64' as const,
  frameCount: 4,
  sampleUnit: 'V',
};
const stftOptions = { fftSize: 4, windowLength: 4, hopSize: 4, window: 'rectangular', precision: 'float64' } as const;
const melOptions = { bandCount: 2, minFrequency: 0, maxFrequency: 4, scale: 'slaney', normalization: 'none' } as const;

describe('validation priority', () => {
  it('keeps the original order of FFT coordinate and shape checks in each transform', () => {
    const input = powerSpectrogram(stft(pcm, stftOptions));
    const bad = {
      ...input,
      shape: { ...input.shape, frameCount: -1 },
      configuration: { ...input.configuration, fftSize: 3 },
    };
    expect(() => melSpectrogram(bad, melOptions)).toThrow('Invalid FFT frequency axis');
    expect(() => spectralRolloff(bad, { fraction: 0.5 })).toThrow('Invalid spectrogram shape');
  });

  it('checks values for each channel before validating the next channel', () => {
    const input = powerSpectrogram(stft(pcm, stftOptions));
    const bad = { ...input, channels: [new Float64Array([-1, 0, 0]), new Float64Array(1)] };
    expect(() => melSpectrogram(bad, melOptions)).toThrow('Spectrogram values must be finite and nonnegative');
    expect(() => spectralRolloff(bad, { fraction: 0.5 })).toThrow('Spectrogram values must be finite and nonnegative');
  });

  it('retains the Mel coordinate, channel, and band-count checks in their original order', () => {
    const mel = melSpectrogram(powerSpectrogram(stft(pcm, stftOptions)), melOptions);
    expect(() =>
      decibelSpectrogram({ ...mel, channels: [], filterPointsHz: new Float64Array(0) }, { reference: 1, floorDb: -80 }),
    ).toThrow('Spectrogram channels must be a nonempty array');
    const db = decibelSpectrogram(mel, { reference: 1, floorDb: -80 });
    expect(() => mfcc({ ...db, shape: { frameCount: -1, binCount: 0 } }, { coefficientCount: 1 })).toThrow(
      'bandCount must be an integer',
    );
  });

  it('keeps STFT budget validation before axes and RMS axes before budget', () => {
    const input = { ...pcm, sampleRate: Number.MIN_VALUE };
    expect(() => stft(input, stftOptions, { maxOutputBytes: 0 })).toThrow(/bytes/);
    expect(() =>
      rmsEnergy(input, { windowLength: 4, hopSize: 4, precision: 'float64' }, { maxOutputBytes: 0 }),
    ).toThrow(/axis coordinates/);
  });
});
