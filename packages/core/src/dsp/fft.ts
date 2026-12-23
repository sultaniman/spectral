/** @file Radix-2 real-input FFT plan and workspace. */

export const MAX_FFT_SIZE = 2 ** 20;

/** Supported radix-2 transform sizes, from 2 through 2^20. */
export function isSupportedFftSize(size: number): boolean {
  // A power of two has exactly one set bit. Clearing that bit yields zero.
  return (
    Number.isInteger(size) &&
    size >= 2 &&
    size <= MAX_FFT_SIZE &&
    (size & (size - 1)) === 0
  );
}

/**
 * Create a forward, unnormalized FFT for `size` real samples.
 * Each transform overwrites the workspace. Read bins 0 through `size / 2` from both arrays.
 * The plan and workspace use 28 bytes per FFT point.
 * @see https://numpy.org/doc/2.2/reference/routines.fft.html Forward DFT sign and normalization conventions.
 */
export function createRealFft(size: number): {
  transform(input: Float64Array): void;
  readonly real: Float64Array;
  readonly imaginary: Float64Array;
} {
  if (!isSupportedFftSize(size)) {
    throw new RangeError('Unsupported FFT size');
  }

  const real = new Float64Array(size);
  const imaginary = new Float64Array(size);
  const reversed = new Uint32Array(size);
  const cosine = new Float64Array(size / 2);
  const sine = new Float64Array(size / 2);

  // Bit reversal puts the input in the order needed by the first butterfly stage.
  // For size = 8, reverse the three bits of each index:
  //
  //   Index       0   1   2   3   4   5   6   7
  //   Binary    000 001 010 011 100 101 110 111
  //   Reversed  000 100 010 110 001 101 011 111
  //   Input       0   4   2   6   1   5   3   7
  //
  // This places samples (0, 4), (2, 6), (1, 5), (3, 7) in adjacent pairs.
  // Increment the reversed index from its leftmost bit, carrying through set bits.
  // Example: 100 -> 000 (clear the first bit) -> 010 (set the next bit).
  for (let index = 1, reversedIndex = 0; index < size; index++) {
    let bit = size >> 1;

    while (reversedIndex & bit) {
      reversedIndex ^= bit;
      bit >>= 1;
    }

    reversedIndex ^= bit;
    reversed[index] = reversedIndex;
  }

  // Precompute the complex roots of unity exp(-2 * pi * i * k / N) for the forward transform.
  for (let index = 0; index < size / 2; index++) {
    const angle = (-2 * Math.PI * index) / size;
    cosine[index] = Math.cos(angle);
    sine[index] = Math.sin(angle);
  }

  return {
    real,
    imaginary,
    transform(input) {
      if (input.length !== size) {
        throw new RangeError('FFT input length must equal FFT size');
      }

      // Real input starts with zero imaginary components. Work in bit-reversed order in place.
      for (let index = 0; index < size; index++) {
        real[index] = input[reversed[index]];
        imaginary[index] = 0;
      }

      // Each radix-2 stage combines pairs of smaller transforms, doubling their length.
      for (let stageSize = 2; stageSize <= size; stageSize *= 2) {
        const halfStage = stageSize / 2;

        // Each stage reuses a subset of the full-size twiddle table.
        const twiddleStride = size / stageSize;

        for (let blockStart = 0; blockStart < size; blockStart += stageSize) {
          for (let offset = 0; offset < halfStage; offset++) {
            const evenIndex = blockStart + offset;
            const oddIndex = evenIndex + halfStage;
            const twiddleIndex = offset * twiddleStride;
            const cos = cosine[twiddleIndex];
            const sin = sine[twiddleIndex];

            // Rotate the odd-indexed spectrum by its twiddle factor using complex multiplication.
            const rotatedReal = cos * real[oddIndex] - sin * imaginary[oddIndex];
            const rotatedImaginary = sin * real[oddIndex] + cos * imaginary[oddIndex];
            const evenReal = real[evenIndex];
            const evenImaginary = imaginary[evenIndex];

            // The butterfly produces the corresponding sum and difference bins.
            real[evenIndex] = evenReal + rotatedReal;
            imaginary[evenIndex] = evenImaginary + rotatedImaginary;
            real[oddIndex] = evenReal - rotatedReal;
            imaginary[oddIndex] = evenImaginary - rotatedImaginary;
          }
        }
      }
    },
  };
}
