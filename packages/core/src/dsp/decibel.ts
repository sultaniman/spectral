/** @file Scalar magnitude and power to decibel conversion. */

/** Input quantity determining the logarithmic conversion factor. */
export type DecibelSourceQuantity = 'magnitude' | 'power';

/** Reference and floor for decibel conversion. */
export interface DecibelOptions {
  readonly reference: number;
  readonly floorDb: number;
}

// Logarithmic magnitude and power conventions: https://librosa.org/doc/0.11.0/generated/librosa.power_to_db.html
// https://librosa.org/doc/0.11.0/generated/librosa.amplitude_to_db.html
const magnitudeDbFactor = 20;
const powerDbFactor = 10;

/** Require a positive reference and finite nonpositive floor. */
export function validateDecibelOptions(options: DecibelOptions): void {
  if (
    !options ||
    !Number.isFinite(options.reference) ||
    options.reference <= 0 ||
    !Number.isFinite(options.floorDb) ||
    options.floorDb > 0
  ) {
    throw new RangeError(
      'Reference must be positive and floorDb must be finite and nonpositive',
    );
  }
}

/** Create a scalar conversion relative to an explicit reference. */
export function createDecibelConverter(
  quantity: DecibelSourceQuantity,
  options: DecibelOptions,
): (value: number) => number {
  if (quantity !== 'magnitude' && quantity !== 'power') {
    throw new TypeError('Expected magnitude or power');
  }

  validateDecibelOptions(options);

  // Power is proportional to squared magnitude, giving 10 log10 for power and 20 log10 for magnitude.
  const factor = quantity === 'magnitude' ? magnitudeDbFactor : powerDbFactor;
  const referenceLog = Math.log10(options.reference);
  const floorDb = options.floorDb;

  return (value) => {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError('Spectrogram values must be finite and nonnegative');
    }

    // Zero maps directly to the floor since log10(0) is negative infinity.
    // Subtract logarithms to avoid overflow or underflow in value / reference.
    return value === 0
      ? floorDb
      : Math.max(floorDb, factor * (Math.log10(value) - referenceLog));
  };
}
