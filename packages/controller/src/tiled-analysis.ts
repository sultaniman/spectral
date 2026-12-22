import type { AudioSource } from '@spectral/core';
import {
  createTiledSpectrogramModel,
  type IndexRange,
  type SpectrogramData,
  type TiledSpectrogramModel,
  type SpectrogramTile,
} from '@spectral/visualization';
import { validateControllerSource } from './source.js';
import type { AnalysisState } from './types.js';

const defaultFramesPerTile = 256;
const defaultMaxTiles = 16;
const defaultMaxBytes = 64 * 1024 * 1024;

export interface TileLoadRequest {
  readonly source: AudioSource;
  readonly startFrame: number;
  readonly endFrame: number;
  readonly signal: AbortSignal;
}
export interface TiledAnalysisProvider {
  describe(source: AudioSource): SpectrogramData;
  loadTile(request: TileLoadRequest): SpectrogramData | PromiseLike<SpectrogramData>;
}
export interface TiledAnalysisOptions {
  readonly provider: TiledAnalysisProvider;
  /** Fixed number of analysis frames per tile, except at EOF. */
  readonly framesPerTile?: number;
  readonly maxTiles?: number;
  /** Maximum retained tile backing-buffer bytes, in addition to the count limit. */
  readonly maxBytes?: number;
}
export interface TiledAnalysisSnapshot {
  readonly model: TiledSpectrogramModel;
  readonly visibleFrames: IndexRange;
  readonly requestedFrames: IndexRange;
  readonly limited: boolean;
  readonly cachedTiles: number;
  readonly cachedBytes: number;
}

/** Tile buffers are borrowed; cache accounting excludes the separately retained description. */
export function createTiledAnalysisSession(
  source: AudioSource,
  options: TiledAnalysisOptions,
  onChange: (snapshot: TiledAnalysisSnapshot, analysis: AnalysisState) => void,
) {
  const framesPerTile = options.framesPerTile ?? defaultFramesPerTile;
  const maxTiles = options.maxTiles ?? defaultMaxTiles;
  const maxBytes = options.maxBytes ?? defaultMaxBytes;
  for (const n of [framesPerTile, maxTiles, maxBytes]) {
    if (!Number.isSafeInteger(n) || n < 1) {
      throw new RangeError('Tile budgets must be positive safe integers');
    }
  }

  validateControllerSource(source);
  if (!source.seekable || source.frameCount === null) {
    throw new RangeError('Tiled analysis requires a known-length seekable source');
  }

  const provider = options.provider;
  if (!provider || typeof provider.describe !== 'function' || typeof provider.loadTile !== 'function') {
    throw new TypeError('Expected a tiled analysis provider');
  }

  const loadTile = provider.loadTile.bind(provider);
  const metadata = provider.describe(source);
  const hopSize = metadata.transform === 'stft' ? metadata.configuration.hopSize : metadata.configuration.stft.hopSize;
  if (
    metadata.shape.frameCount !== 0 ||
    metadata.axes.time.start !== 0 ||
    metadata.sampleRate !== source.sampleRate ||
    metadata.channels.length !== source.channelCount ||
    !Number.isSafeInteger(hopSize) ||
    hopSize < 1 ||
    metadata.axes.time.step !== hopSize / source.sampleRate
  ) {
    throw new RangeError('Invalid tile description');
  }

  const totalFrames = Math.ceil(source.frameCount / hopSize);
  const cache = new Map<number, { tile: SpectrogramTile; bytes: number }>();
  let bytes = 0;
  let visible: IndexRange = Object.freeze({ start: 0, endExclusive: 0 });
  let target: IndexRange = visible;
  let limited = false;
  let disposed = false;
  let pending: { start: number; controller: AbortController } | undefined;
  let generation = 0;
  let stopped = false;
  let lastState: AnalysisState = { status: 'idle' };
  let snapshot: TiledAnalysisSnapshot;
  const makeSnapshot = (): TiledAnalysisSnapshot =>
    Object.freeze({
      model: createTiledSpectrogramModel(
        metadata,
        totalFrames,
        [...cache.values()].map((entry) => entry.tile).sort((a, b) => a.startFrame - b.startFrame),
      ),
      visibleFrames: visible,
      requestedFrames: target,
      limited,
      cachedTiles: cache.size,
      cachedBytes: bytes,
    });
  snapshot = makeSnapshot();
  const publish = (state: AnalysisState) => {
    if (!disposed) {
      snapshot = makeSnapshot();
      lastState = state;
      onChange(snapshot, state);
    }
  };
  const inTarget = (start: number) => start >= target.start && start < target.endExclusive;
  const countBytes = (result: SpectrogramData) => {
    const buffers = new Set<ArrayBufferLike>();
    for (const channel of result.channels) {
      buffers.add(channel.buffer);
    }
    if (result.transform === 'mel-spectrogram') {
      buffers.add(result.axes.frequency.values.buffer);
      buffers.add(result.filterPointsHz.buffer);
    }
    let total = 0;
    for (const buffer of buffers) {
      total += buffer.byteLength;
    }
    return total;
  };
  const progress = () => {
    const count = Math.ceil((target.endExclusive - target.start) / framesPerTile);
    if (!count) {
      return 1;
    }
    let found = 0;
    for (const key of cache.keys()) {
      if (inTarget(key)) {
        found++;
      }
    }
    return found / count;
  };
  const schedule = () => {
    const version = generation;
    queueMicrotask(() => {
      if (!disposed && !stopped && version === generation) pump();
    });
  };
  const pump = () => {
    if (pending || disposed || stopped) {
      return;
    }
    const count = Math.ceil((target.endExclusive - target.start) / framesPerTile);
    // Load near the center first, so a partially available viewport has useful data quickly.
    let left = Math.floor((count - 1) / 2);
    let right = left + 1;
    let start: number | undefined;
    while (left >= 0 || right < count) {
      if (left >= 0) {
        const candidate = target.start + left-- * framesPerTile;
        if (!cache.has(candidate)) {
          start = candidate;
          break;
        }
      }
      if (right < count) {
        const candidate = target.start + right++ * framesPerTile;
        if (!cache.has(candidate)) {
          start = candidate;
          break;
        }
      }
    }

    if (start === undefined) {
      return;
    }
    const controller = new AbortController();
    const work = { start, controller };
    pending = work;
    const end = Math.min(start + framesPerTile, totalFrames);
    Promise.resolve()
      .then(() => {
        if (disposed || pending !== work) {
          return undefined;
        }
        return loadTile({ source, startFrame: work.start, endFrame: end, signal: controller.signal });
      })
      .then(
        (result) => {
          if (disposed || pending !== work) {
            return;
          }
          pending = undefined;
          try {
            if (!result) {
              throw new TypeError('Missing tile result');
            }
            if (result.shape.frameCount !== end - work.start) {
              throw new RangeError('Invalid tile frame count');
            }
            const tile = { startFrame: work.start, result };
            createTiledSpectrogramModel(metadata, totalFrames, [tile]);
            const size = countBytes(result);
            if (size > maxBytes) {
              limited = true;
              stopped = true;
              publish({ status: 'error', error: new RangeError('Tile exceeds cache budget') });
              return;
            }
            for (const [key, entry] of cache) {
              if (cache.size < maxTiles && bytes + size <= maxBytes) {
                break;
              }
              if (!inTarget(key)) {
                cache.delete(key);
                bytes -= entry.bytes;
              }
            }
            if (cache.size >= maxTiles || bytes + size > maxBytes) {
              limited = true;
              stopped = true;
              publish({ status: 'ready' });
              return;
            }
            cache.set(work.start, { tile, bytes: size });
            bytes += size;
            publish(progress() === 1 ? { status: 'ready' } : { status: 'running', progress: progress() });
            schedule();
          } catch (error) {
            stopped = true;
            publish({ status: 'error', error });
          }
        },
        (error) => {
          if (disposed || pending !== work) {
            return;
          }
          pending = undefined;
          stopped = true;
          publish({ status: 'error', error });
        },
      );
  };
  return {
    getSnapshot: () => snapshot,
    request(range: IndexRange) {
      if (disposed) {
        return;
      }
      if (
        !Number.isSafeInteger(range.start) ||
        !Number.isSafeInteger(range.endExclusive) ||
        range.start < 0 ||
        range.endExclusive < range.start ||
        range.endExclusive > totalFrames
      )
        throw new RangeError('Invalid visible frame range');
      if (
        range.start === visible.start &&
        range.endExclusive === visible.endExclusive &&
        (lastState.status === 'running' || lastState.status === 'ready')
      )
        return;
      visible = Object.freeze({ ...range });
      const first = Math.floor(range.start / framesPerTile);
      const last = range.start === range.endExclusive ? first : Math.ceil(range.endExclusive / framesPerTile);
      const perFrame = metadata.shape.binCount * metadata.channels.length * (metadata.precision === 'float32' ? 4 : 8);
      const fixed =
        metadata.transform === 'mel-spectrogram'
          ? metadata.axes.frequency.values.byteLength + metadata.filterPointsHz.byteLength
          : 0;
      let capacity = Math.min(maxTiles, Math.floor(maxBytes / (perFrame * framesPerTile + fixed)));
      let shortOnly = false;
      if (
        capacity === 0 &&
        last > first &&
        (totalFrames - (last - 1) * framesPerTile) * perFrame + fixed <= maxBytes &&
        last === Math.ceil(totalFrames / framesPerTile)
      ) {
        capacity = 1;
        shortOnly = true;
      }
      const count = Math.min(last - first, capacity);
      const startTile = shortOnly ? last - 1 : Math.min(last - count, first + Math.floor((last - first - count) / 2));
      target = Object.freeze({
        start: startTile * framesPerTile,
        endExclusive: Math.min(totalFrames, (startTile + count) * framesPerTile),
      });
      limited = count < last - first;
      for (const [key, entry] of [...cache])
        if (inTarget(key)) {
          cache.delete(key);
          cache.set(key, entry);
        }
      const obsolete = pending && !inTarget(pending.start) ? pending : undefined;
      if (obsolete) {
        pending = undefined;
      }

      const revision = ++generation;
      stopped = false;
      try {
        if (count === 0 && last > first) {
          stopped = true;
          publish({ status: 'error', error: new RangeError('Tile exceeds cache budget') });
        } else {
          const fraction = progress();
          publish(fraction === 1 ? { status: 'ready' } : { status: 'running', progress: fraction });
        }
      } finally {
        // Abort listeners can reenter the scheduler. They must observe the newer target.
        obsolete?.controller.abort();
      }

      if (generation === revision && !stopped && !disposed) schedule();
    },
    cancel() {
      if (disposed) {
        return;
      }
      generation++;
      stopped = true;
      const old = pending;
      pending = undefined;
      try {
        publish({ status: 'cancelled' });
      } finally {
        old?.controller.abort();
      }
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      generation++;
      const old = pending;
      pending = undefined;
      cache.clear();
      bytes = 0;
      snapshot = makeSnapshot();
      old?.controller.abort();
    },
  };
}
