/** @file Shared typed-buffer result shapes. */

/** Storage precision and real-valued channel buffers. */
export type RealChannelValues =
  | { readonly precision: 'float32'; readonly channels: readonly Float32Array[] }
  | { readonly precision: 'float64'; readonly channels: readonly Float64Array[] };
