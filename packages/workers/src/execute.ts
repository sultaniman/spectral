/** Executes supported analysis plans against PCM data. */

import {
  stft,
  stftBlock,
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
import type {
  WorkerAnalysisPlan,
  WorkerResultFor,
  WorkerAnalysisResult,
} from './protocol.js';

/** Count completed transform stages, with each optional conversion adding one stage. */
function stageCount(plan: WorkerAnalysisPlan): number {
  switch (plan?.output) {
    case 'stft':
    case 'rms':
    case 'waveform-envelope':
      return 1;
    case 'magnitude':
    case 'power':
      return plan.decibels === undefined ? 2 : 3;
    case 'mel':
      return plan.decibels === undefined ? 3 : 4;
    case 'mfcc':
      return 5;
    case 'spectral-centroid':
    case 'spectral-bandwidth':
    case 'spectral-flux':
    case 'spectral-rolloff':
      return 3;
    default:
      throw new TypeError('Invalid analysis output');
  }
}

/** Execute the requested transform chain, using the supplied stage completion callback and optional global block coordinates. */
function runPipeline(
  pcm: PcmSignal,
  plan: WorkerAnalysisPlan,
  completed: <T>(result: T) => T,
  block?: { startFrame: number; frameCount: number },
): WorkerAnalysisResult {
  if (plan.output === 'rms') {
    return completed(rmsEnergy(pcm, plan.rms, plan.execution));
  }

  if (plan.output === 'waveform-envelope') {
    return completed(waveformEnvelope(pcm, plan.waveform, plan.execution));
  }

  const complex = completed(
    block
      ? stftBlock({ ...block, pcm }, plan.stft, plan.execution)
      : stft(pcm, plan.stft, plan.execution),
  );
  if (plan.output === 'stft') {
    return complex;
  }

  if (plan.output === 'mel' || plan.output === 'mfcc') {
    const power = completed(powerSpectrogram(complex, plan.execution));
    const mel = completed(melSpectrogram(power, plan.mel, plan.execution));

    if (plan.output === 'mfcc') {
      const decibels = completed(decibelSpectrogram(mel, plan.decibels, plan.execution));
      return completed(mfcc(decibels, plan.mfcc, plan.execution));
    }

    return plan.decibels === undefined
      ? mel
      : completed(decibelSpectrogram(mel, plan.decibels, plan.execution));
  }

  if (plan.output === 'power' || plan.output === 'spectral-rolloff') {
    const power = completed(powerSpectrogram(complex, plan.execution));

    if (plan.output === 'spectral-rolloff') {
      return completed(spectralRolloff(power, plan.rolloff, plan.execution));
    }

    return plan.decibels === undefined
      ? power
      : completed(decibelSpectrogram(power, plan.decibels, plan.execution));
  }

  const magnitude = completed(magnitudeSpectrogram(complex, plan.execution));

  switch (plan.output) {
    case 'magnitude':
      return plan.decibels === undefined
        ? magnitude
        : completed(decibelSpectrogram(magnitude, plan.decibels, plan.execution));
    case 'spectral-centroid':
      return completed(spectralCentroid(magnitude, plan.execution));
    case 'spectral-bandwidth':
      return completed(spectralBandwidth(magnitude, plan.execution));
    case 'spectral-flux':
      return completed(spectralFlux(magnitude, plan.execution));
  }
}

/** Execute an analysis plan against PCM and report progress across its stages. */
export function executeAnalysis<P extends WorkerAnalysisPlan>(
  pcm: PcmSignal,
  plan: P,
  reportProgress?: (fraction: number) => void,
  block?: { startFrame: number; frameCount: number },
): WorkerResultFor<P> {
  const total = stageCount(plan);
  let done = 0;
  const completed = <T>(result: T): T => {
    reportProgress?.(++done / total);
    return result;
  };

  reportProgress?.(0);
  return runPipeline(pcm, plan, completed, block) as WorkerResultFor<P>;
}
