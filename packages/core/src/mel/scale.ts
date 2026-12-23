/** @file HTK and Slaney frequency scale conversions. */

/** Supported HTK and Slaney Mel frequency conventions. */
export type MelScale = 'htk' | 'slaney';

// HTK and Slaney frequency conversion formulas: https://librosa.org/doc/0.11.0/_modules/librosa/core/convert.html#hz_to_mel
const htkMelScale = 2595;
const htkFrequencyOffsetHz = 700;

// Slaney uses a linear scale below 1 kHz and a logarithmic scale above it.
const slaneyLinearStep = 200 / 3;
const slaneyBreakpointHz = 1000;
const slaneyBreakpointMel = 15;
const slaneyLogStep = Math.log(6.4) / 27;

/** Apply the selected Mel formula to a validated frequency. */
export function frequencyToMelUnchecked(frequency: number, scale: MelScale): number {
  if (scale === 'htk') {
    // HTK defines m = 2595 log10(1 + f / 700). log1p preserves precision near zero.
    return (htkMelScale / Math.LN10) * Math.log1p(frequency / htkFrequencyOffsetHz);
  }

  return frequency < slaneyBreakpointHz
    ? frequency / slaneyLinearStep
    : slaneyBreakpointMel + Math.log(frequency / slaneyBreakpointHz) / slaneyLogStep;
}

/** Invert the selected Mel formula for a validated coordinate. */
export function melToFrequencyUnchecked(mel: number, scale: MelScale): number {
  if (scale === 'htk') {
    // Invert the HTK formula using expm1 for small Mel values.
    return htkFrequencyOffsetHz * Math.expm1((mel * Math.LN10) / htkMelScale);
  }

  return mel < slaneyBreakpointMel
    ? mel * slaneyLinearStep
    : slaneyBreakpointHz * Math.exp(slaneyLogStep * (mel - slaneyBreakpointMel));
}

/** Validate a scalar coordinate and apply its conversion. */
function convertMelCoordinate(
  input: number,
  scale: MelScale,
  convert: (input: number, scale: MelScale) => number,
): number {
  if ((scale !== 'htk' && scale !== 'slaney') || !Number.isFinite(input) || input < 0) {
    throw new RangeError('Invalid or unrepresentable Mel conversion');
  }

  const output = convert(input, scale);
  if (!Number.isFinite(output) || output < 0 || (input > 0 && output === 0)) {
    throw new RangeError('Invalid or unrepresentable Mel conversion');
  }

  return output;
}

/** Convert a nonnegative frequency in Hz to the selected Mel convention. */
export function frequencyToMel(frequencyHz: number, scale: MelScale): number {
  return convertMelCoordinate(frequencyHz, scale, frequencyToMelUnchecked);
}

/** Convert a nonnegative Mel coordinate to frequency in Hz. */
export function melToFrequency(mel: number, scale: MelScale): number {
  return convertMelCoordinate(mel, scale, melToFrequencyUnchecked);
}
