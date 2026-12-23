/** @file Public browser-safe PCM, transforms, and audio feature APIs. */

export {
  hasAudioChunkChannels,
  hasAudioChunkShape,
  matchesPrecision,
  snapshotAudioSource,
  validateAudioSource,
  validatePcm,
} from './pcm.js';
export type { AudioChunk, AudioSource, PcmSamples, PcmSignal, Precision } from './pcm.js';
export { stft, stftBlock } from './stft/stft.js';
export { stftChunks, readStftBlocks } from './stft/chunks.js';
export type { ChunkedStftOptions } from './stft/chunks.js';
export type {
  StftBlock,
  StftChunk,
  StftChannelData,
  StftExecutionOptions,
  StftOptions,
  StftResult,
  UniformAxis,
} from './stft/types.js';
export { magnitudeSpectrogram, powerSpectrogram } from './stft/spectrogram.js';
export type { SpectrogramResult } from './stft/spectrogram.js';
export { decibelSpectrogram } from './stft/decibels.js';
export type { DecibelOptions, DecibelSpectrogramResult } from './stft/decibels.js';
export { createDecibelConverter } from './dsp/decibel.js';
export type { DecibelSourceQuantity } from './dsp/decibel.js';

export { melSpectrogram } from './mel/spectrogram.js';
export type { MelSpectrogramResult } from './mel/spectrogram.js';
export type { MelOptions } from './mel/filter-bank.js';
export { frequencyToMel, melToFrequency } from './mel/scale.js';
export type { MelScale } from './mel/scale.js';
export type { MelDecibelSpectrogramResult } from './stft/decibels.js';
export { mfcc } from './features/mfcc.js';
export type { MfccOptions, MfccResult } from './features/mfcc.js';
export { rmsEnergy } from './features/rms.js';
export type { RmsOptions, RmsEnergyResult } from './features/rms.js';
export {
  spectralCentroid,
  spectralBandwidth,
  spectralRolloff,
  spectralFlux,
} from './features/spectral.js';
export type {
  SpectralCentroidResult,
  SpectralBandwidthResult,
  SpectralRolloffOptions,
  SpectralRolloffResult,
  SpectralFluxResult,
} from './features/spectral.js';
export { waveformEnvelope, createWaveformBucketEdges } from './waveform.js';
export type { WaveformEnvelopeOptions, WaveformEnvelopeResult } from './waveform.js';
