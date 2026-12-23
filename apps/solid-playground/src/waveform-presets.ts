import type { WaveformStyle } from '@spectral/solid';

export const waveformPresets = {
  square: { gapRatio: 0.32, borderRadius: 0 },
  rounded: { gapRatio: 0.4, borderRadius: Number.MAX_SAFE_INTEGER },
  filled: { gapRatio: 0, borderRadius: 0 },
  signed: { mode: 'signed', gapRatio: 0, borderRadius: 0 },
} as const satisfies Record<string, WaveformStyle>;

export type WaveformPreset = keyof typeof waveformPresets;

export const waveformPresetOptions = [
  { value: 'square', label: 'Square bars' },
  { value: 'rounded', label: 'Rounded bars' },
  { value: 'filled', label: 'Filled envelope' },
  { value: 'signed', label: 'Signed envelope' },
] as const;
