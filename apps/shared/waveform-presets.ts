/** Share waveform display presets between the playground implementations. */
/** Rendering options for each named waveform style. */
export const waveformPresets = {
  square: { gapRatio: 0.32, borderRadius: 0 },
  rounded: { gapRatio: 0.4, borderRadius: Number.MAX_SAFE_INTEGER },
  filled: { gapRatio: 0, borderRadius: 0 },
  signed: { mode: 'signed', gapRatio: 0, borderRadius: 0 },
} as const;

/** Name of a shared waveform rendering preset. */
export type WaveformPreset = keyof typeof waveformPresets;

/** Labels and values for waveform style controls. */
export const waveformPresetOptions = [
  { value: 'square', label: 'Square bars' },
  { value: 'rounded', label: 'Rounded bars' },
  { value: 'filled', label: 'Filled envelope' },
  { value: 'signed', label: 'Signed envelope' },
] as const;
