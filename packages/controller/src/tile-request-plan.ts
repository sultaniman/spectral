/** Plans visible tile requests and measures cache coverage and memory. */

import type { IndexRange, SpectrogramData } from '@spectrals/visualization';

/** Describe how much of a visible frame range has data. */
export type TileCoverage = 'none' | 'partial' | 'complete';

/** Describe the bounded tile target and whether the visible request fits its budgets. */
export interface TileRequestPlan {
  readonly target: IndexRange;
  readonly limited: boolean;
  readonly fits: boolean;
}

/** Bound the aligned interval before enumerating tiles, even for very long sources. */
export function planTileRequest(
  range: IndexRange,
  totalFrames: number,
  framesPerTile: number,
  maxTiles: number,
  maxBytes: number,
  bytesPerFrame: number,
  fixedTileBytes: number,
): TileRequestPlan {
  const first = Math.floor(range.start / framesPerTile);
  const last =
    range.start === range.endExclusive
      ? first
      : Math.ceil(range.endExclusive / framesPerTile);
  const fullTileBytes = bytesPerFrame * framesPerTile + fixedTileBytes;
  const capacity = Math.min(maxTiles, Math.floor(maxBytes / fullTileBytes));
  let count = Math.min(last - first, capacity);
  let start = Math.min(last - count, first + Math.floor((last - first - count) / 2));

  // The final tile may be shorter, so it can admit one more tile within the same budget.
  if (last > first && last === Math.ceil(totalFrames / framesPerTile)) {
    const finalBytes =
      (totalFrames - (last - 1) * framesPerTile) * bytesPerFrame + fixedTileBytes;
    if (finalBytes <= maxBytes && maxTiles > 0) {
      const finalCount = Math.min(
        last - first,
        maxTiles,
        1 + Math.floor((maxBytes - finalBytes) / fullTileBytes),
      );
      if (finalCount > count) {
        count = finalCount;
        start = last - count;
      }
    }
  }

  return {
    target: Object.freeze({
      start: start * framesPerTile,
      endExclusive: Math.min(totalFrames, (start + count) * framesPerTile),
    }),
    limited: count < last - first,
    fits: count > 0 || first === last,
  };
}

/** Count actual distinct backing buffers within one returned tile. */
export function tileBufferBytes(result: SpectrogramData): number {
  const buffers = new Set<ArrayBufferLike>(
    result.channels.map((channel) => channel.buffer),
  );

  if (result.transform === 'mel-spectrogram') {
    buffers.add(result.axes.frequency.values.buffer);
    buffers.add(result.filterPointsHz.buffer);
  }

  let bytes = 0;
  for (const buffer of buffers) bytes += buffer.byteLength;

  return bytes;
}

/** Cached tiles are aligned and disjoint. Coverage is measured within the visible range. */
export function tileCoverage(
  range: IndexRange,
  tiles: Iterable<{
    readonly tile: { readonly startFrame: number; readonly result: SpectrogramData };
  }>,
): TileCoverage {
  if (range.start === range.endExclusive) return 'complete';

  let covered = 0;
  for (const { tile } of tiles) {
    covered += Math.max(
      0,
      Math.min(range.endExclusive, tile.startFrame + tile.result.shape.frameCount) -
        Math.max(range.start, tile.startFrame),
    );
  }

  if (covered === 0) return 'none';
  return covered === range.endExclusive - range.start ? 'complete' : 'partial';
}
