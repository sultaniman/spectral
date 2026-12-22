export { validatePcm } from './pcm.js';
export type { AudioChunk, AudioSource, PcmSamples, PcmSignal, Precision } from './pcm.js';
export { stft } from './stft/stft.js';
export type { StftChannelData, StftExecutionOptions, StftOptions, StftResult, UniformAxis } from './stft/types.js';
export { magnitudeSpectrogram, powerSpectrogram } from './stft/spectrogram.js';
export type { SpectrogramResult } from './stft/spectrogram.js';
export { decibelSpectrogram } from './stft/decibels.js';
export type { DecibelOptions, DecibelSpectrogramResult } from './stft/decibels.js';

export { melSpectrogram } from './mel/spectrogram.js';
export type { MelSpectrogramResult } from './mel/spectrogram.js';
export type { MelOptions } from './mel/filter-bank.js';
export type { MelDecibelSpectrogramResult } from './stft/decibels.js';
export { mfcc } from './features/mfcc.js';
export type { MfccOptions, MfccResult } from './features/mfcc.js';
export { rmsEnergy } from './features/rms.js';
export type { RmsOptions, RmsEnergyResult } from './features/rms.js';
export { spectralCentroid, spectralBandwidth, spectralRolloff, spectralFlux } from './features/spectral.js';
export type {
  SpectralCentroidResult,
  SpectralBandwidthResult,
  SpectralRolloffOptions,
  SpectralRolloffResult,
  SpectralFluxResult,
} from './features/spectral.js';
