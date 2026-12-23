/** @file Shared left-aligned frame geometry. */

/** Geometry of left-aligned frames whose starts fall inside the input. */
export function frameGeometry(sampleCount: number, hopSize: number, sampleRate: number) {
  const frameCount = Math.ceil(sampleCount / hopSize);
  const timeStep = hopSize / sampleRate;
  const lastFrameTime = Math.max(0, frameCount - 1) * timeStep;
  return { frameCount, timeStep, lastFrameTime };
}

/** Number of input samples available in a left-aligned, zero-padded window. */
export function availableFrameSamples(
  sampleCount: number,
  frameStart: number,
  windowLength: number,
): number {
  return Math.min(windowLength, sampleCount - frameStart);
}
