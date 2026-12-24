/** Default limits for a worker's PCM blocks and result buffers. */

const bytesPerMiB = 1024 ** 2;

export const defaultMaxInputBytes = 64 * bytesPerMiB;
export const defaultMaxReadFrames = 65_536;
export const defaultMaxOutputBytes = 128 * bytesPerMiB;
