/** Tests for workers execute behavior. */

import { describe, expect, it } from 'vitest';
import {
  stft,
  magnitudeSpectrogram,
  powerSpectrogram,
  melSpectrogram,
  decibelSpectrogram,
  mfcc,
  rmsEnergy,
  spectralCentroid,
  spectralBandwidth,
  spectralFlux,
  spectralRolloff,
  waveformEnvelope,
  type PcmSignal,
} from '@spectrals/core';
import { executeAnalysis } from '../src/execute.js';
import { extractWaveformEnvelope } from '../src/waveform.js';
import { copyPcmForTransfer, resultTransferables } from '../src/transfer.js';
import type { WorkerAnalysisPlan } from '../src/protocol.js';

const pcm: PcmSignal = {
  sampleRate: 8,
  frameCount: 4,
  precision: 'float32',
  sampleUnit: null,
  channels: [new Float32Array([1, 0, -1, 0])],
};
const options = {
  fftSize: 4,
  windowLength: 4,
  hopSize: 4,
  window: 'rectangular',
  precision: 'float32',
} as const;
const melOptions = {
  bandCount: 2,
  minFrequency: 0,
  maxFrequency: 4,
  scale: 'slaney',
  normalization: 'none',
} as const;
const dbOptions = { reference: 1, floorDb: -80 };

describe('worker execution', () => {
  it('rejects malformed source metadata before creating a waveform worker', async () => {
    const source = {
      sampleRate: 8,
      sampleUnit: null,
      channelCount: 1,
      frameCount: 4,
      precision: 'float32' as const,
      seekable: true,
      // oxlint-disable-next-line unicorn/no-new-array -- Test a sparse input.
      channelLabels: new Array(1),
      read: async () => {
        throw new Error('unexpected read');
      },
    };
    await expect(extractWaveformEnvelope(source, { bucketCount: 1 })).rejects.toThrow(
      'channel labels',
    );
  });

  it('matches core pipelines for every output', () => {
    const complex = stft(pcm, options);
    const magnitude = magnitudeSpectrogram(complex);
    const power = powerSpectrogram(complex);
    const mel = melSpectrogram(power, melOptions);
    const db = decibelSpectrogram(mel, dbOptions);
    const rms = { windowLength: 4, hopSize: 4, precision: 'float32' } as const;
    const waveform = { bucketCount: 2 };
    const cases: [WorkerAnalysisPlan, unknown][] = [
      [{ output: 'stft', stft: options }, complex],
      [{ output: 'magnitude', stft: options }, magnitude],
      [
        { output: 'power', stft: options, decibels: dbOptions },
        decibelSpectrogram(power, dbOptions),
      ],
      [{ output: 'mel', stft: options, mel: melOptions }, mel],
      [
        {
          output: 'mfcc',
          stft: options,
          mel: melOptions,
          decibels: dbOptions,
          mfcc: { coefficientCount: 2 },
        },
        mfcc(db, { coefficientCount: 2 }),
      ],
      [{ output: 'rms', rms }, rmsEnergy(pcm, rms)],
      [{ output: 'spectral-centroid', stft: options }, spectralCentroid(magnitude)],
      [{ output: 'spectral-bandwidth', stft: options }, spectralBandwidth(magnitude)],
      [{ output: 'spectral-flux', stft: options }, spectralFlux(magnitude)],
      [
        { output: 'spectral-rolloff', stft: options, rolloff: { fraction: 0.85 } },
        spectralRolloff(power, { fraction: 0.85 }),
      ],
      [{ output: 'waveform-envelope', waveform }, waveformEnvelope(pcm, waveform)],
    ];
    for (const [plan, expected] of cases) {
      const progress: number[] = [];
      expect(executeAnalysis(pcm, plan, (value) => progress.push(value))).toEqual(
        expected,
      );
      expect(progress[0]).toBe(0);
      expect(progress.at(-1)).toBe(1);
    }
  });
  it('copies views and transfers every Mel array without touching the caller', () => {
    const backing = new Float32Array([9, 1, 2, 9]);
    const source: PcmSignal = {
      ...pcm,
      frameCount: 2,
      channels: [backing.subarray(1, 3)],
    };
    const copy = copyPcmForTransfer(source);
    expect([...copy.pcm.channels[0]]).toEqual([1, 2]);
    expect(copy.transfer[0]).not.toBe(backing.buffer);
    const result = executeAnalysis(pcm, {
      output: 'mel',
      stft: options,
      mel: melOptions,
    });
    expect(resultTransferables(result)).toEqual(
      expect.arrayContaining([
        result.channels[0].buffer,
        result.axes.frequency.values.buffer,
        result.filterPointsHz.buffer,
      ]),
    );
    expect([...backing]).toEqual([9, 1, 2, 9]);
  });
  it('rejects sparse inputs and invalid decibel options', () => {
    // oxlint-disable-next-line unicorn/no-new-array -- Test a sparse input.
    const sparse = { ...pcm, channels: new Array(1) } as PcmSignal;
    expect(() => copyPcmForTransfer(sparse)).toThrow();
    // oxlint-disable-next-line unicorn/no-new-array -- Test a sparse input.
    const sparseLabels = { ...pcm, channelLabels: new Array(1) } as PcmSignal;
    expect(() => copyPcmForTransfer(sparseLabels)).toThrow();
    const plan = {
      output: 'power',
      stft: options,
      decibels: null,
    } as unknown as WorkerAnalysisPlan;
    expect(() => executeAnalysis(pcm, plan)).toThrow();
  });
  it('rejects invalid output and execution limits', () => {
    expect(() =>
      executeAnalysis(pcm, { output: 'bad' } as unknown as WorkerAnalysisPlan),
    ).toThrow();
    expect(() =>
      executeAnalysis(pcm, {
        output: 'stft',
        stft: options,
        execution: { maxOutputBytes: 0 },
      }),
    ).toThrow();
  });
});
