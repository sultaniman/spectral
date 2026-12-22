export type StftWindow = 'rectangular' | 'hann-periodic';

/** Build Float64 window weights. Periodic Hann uses `length` as the cosine period. */
export function createWindow(length: number, window: StftWindow): Float64Array {
  const weights = new Float64Array(length);
  if (window === 'rectangular') {
    weights.fill(1);
  } else {
    // A periodic Hann window tapers frame edges to reduce leakage and repeats after length samples.
    for (let i = 0; i < length; i++) {
      weights[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length);
    }
  }

  return weights;
}
