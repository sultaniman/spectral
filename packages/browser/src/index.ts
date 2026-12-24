/** Framework-free mounts for playback and plots that share a recording. */
export { createBrowserSession } from './session.js';
export type { BrowserSession, BrowserSessionSnapshot } from './session.js';
export { mountPlayer, mountSpectrogram, mountWaveform } from './mounts.js';
export { mountPlotNavigation } from '@spectrals/viewer';
