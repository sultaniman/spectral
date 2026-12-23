import type { AudioSource } from '@spectral/core';
import {
  createTiledSpectrogramModel,
  validateSpectrogramOverview,
  type IndexRange,
  type SpectrogramData,
  type SpectrogramOverview,
  type TiledSpectrogramModel,
  type SpectrogramTile,
} from '@spectral/visualization';
import { validateControllerSource } from './source.js';
import type { AnalysisState } from './types.js';

const defaultFramesPerTile = 256;
const defaultMaxTiles = 16;
const defaultMaxBytes = 64 * 1024 * 1024;
const defaultMaxOverviewBytes = 16 * 1024 * 1024;
const defaultOverviewBuckets = 2048;

export interface TileLoadRequest {
  readonly source: AudioSource;
  readonly startFrame: number;
  readonly endFrame: number;
  readonly signal: AbortSignal;
}
export interface TiledAnalysisProvider {
  describe(source: AudioSource): SpectrogramData;
  loadTile(request: TileLoadRequest): SpectrogramData | PromiseLike<SpectrogramData>;
  /** Optional whole-source, time-reduced display representation. */
  loadOverview?(request: OverviewLoadRequest): SpectrogramOverview | PromiseLike<SpectrogramOverview>;
}
export interface OverviewLoadRequest {
  readonly source: AudioSource;
  readonly framesPerBucket: number;
  readonly maxBytes: number;
  readonly signal: AbortSignal;
  readonly reportProgress: (fraction: number) => void;
}
export interface TiledAnalysisOptions {
  readonly provider: TiledAnalysisProvider;
  /** Fixed number of analysis frames per tile, except at EOF. */
  readonly framesPerTile?: number;
  readonly maxTiles?: number;
  /** Maximum retained tile backing-buffer bytes, in addition to the count limit. */
  readonly maxBytes?: number;
  /** Optional independent bound on the complete, peak-reduced overview. */
  readonly overview?:
    | false
    | {
        readonly maxBuckets?: number;
        readonly maxBytes?: number;
        /** Prepare the bounded overview alongside detail tiles for interactive navigation. */
        readonly prefetch?: boolean;
      };
}
export interface TiledAnalysisSnapshot {
  readonly model: TiledSpectrogramModel;
  readonly visibleFrames: IndexRange;
  readonly requestedFrames: IndexRange;
  readonly limited: boolean;
  readonly cachedTiles: number;
  readonly cachedBytes: number;
  /** Cumulative membership checks for each tile in a changed target viewport. */
  readonly cacheHits: number;
  readonly cacheMisses: number;
  /** Cumulative tiles removed to make room for new tiles. */
  readonly cacheEvictions: number;
  readonly overviewActive: boolean;
  readonly overviewBytes: number;
}

type PendingTile = { readonly start: number; readonly controller: AbortController };
type PendingOverview = { readonly controller: AbortController };

/** Tile buffers are borrowed; cache accounting excludes the separately retained description. */
export function createTiledAnalysisSession(
  source: AudioSource,
  options: TiledAnalysisOptions,
  onChange: (snapshot: TiledAnalysisSnapshot, analysis: AnalysisState) => void,
) {
  const framesPerTile = options.framesPerTile ?? defaultFramesPerTile;
  const maxTiles = options.maxTiles ?? defaultMaxTiles;
  const maxBytes = options.maxBytes ?? defaultMaxBytes;
  const maxOverviewBytes =
    options.overview === false ? defaultMaxOverviewBytes : (options.overview?.maxBytes ?? defaultMaxOverviewBytes);
  const maxOverviewBuckets =
    options.overview === false ? defaultOverviewBuckets : (options.overview?.maxBuckets ?? defaultOverviewBuckets);
  const prefetchOverview = options.overview !== false && options.overview?.prefetch === true;
  for (const n of [framesPerTile, maxTiles, maxBytes, maxOverviewBytes, maxOverviewBuckets]) {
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
  const loadOverview = options.overview === false ? undefined : provider.loadOverview?.bind(provider);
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
  const perFrame = metadata.shape.binCount * metadata.channels.length * (metadata.precision === 'float32' ? 4 : 8);
  const overviewBuckets = Math.min(maxOverviewBuckets, Math.floor(maxOverviewBytes / perFrame));
  const framesPerBucket = overviewBuckets > 0 ? Math.max(1, Math.ceil(totalFrames / overviewBuckets)) : undefined;
  const cache = new Map<number, { tile: SpectrogramTile; bytes: number }>();
  let bytes = 0;
  let cacheHits = 0;
  let cacheMisses = 0;
  let cacheEvictions = 0;
  let visible: IndexRange = Object.freeze({ start: 0, endExclusive: 0 });
  let target: IndexRange = visible;
  let limited = false;
  let disposed = false;
  let pending: PendingTile | undefined;
  let pendingOverview: PendingOverview | undefined;
  let overviewPrefetchFailed = false;
  let overview: SpectrogramOverview | undefined;
  let overviewBytes = 0;
  let overviewActive = false;
  let overviewProgress = 0;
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
        { overview, preferOverview: overviewActive },
      ),
      visibleFrames: visible,
      requestedFrames: target,
      limited,
      cachedTiles: cache.size,
      cachedBytes: bytes,
      cacheHits,
      cacheMisses,
      cacheEvictions,
      overviewActive,
      overviewBytes,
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
  const detailState = (): AnalysisState => {
    const fraction = progress();
    if (
      prefetchOverview &&
      loadOverview &&
      framesPerBucket !== undefined &&
      !overview &&
      !overviewPrefetchFailed &&
      target.start < target.endExclusive
    ) {
      return { status: 'running', progress: (fraction + overviewProgress) / 2 };
    }
    return fraction === 1 ? { status: 'ready' } : { status: 'running', progress: fraction };
  };
  const schedule = () => {
    const version = generation;
    queueMicrotask(() => {
      if (!disposed && !stopped && version === generation) pump();
    });
  };
  const pumpOverview = () => {
    if (!loadOverview || framesPerBucket === undefined || overview || pendingOverview) return;

    const controller = new AbortController();
    const work: PendingOverview = { controller };
    pendingOverview = work;
    overviewProgress = 0;
    const failed = (error: unknown) => {
      overviewPrefetchFailed = true;
      if (overviewActive) {
        stopped = true;
        publish({ status: 'error', error });
      } else if (!stopped) {
        publish(detailState());
      }
    };
    Promise.resolve()
      .then(() => {
        if (disposed || pendingOverview !== work) return undefined;
        return loadOverview({
          source,
          framesPerBucket,
          maxBytes: maxOverviewBytes,
          signal: controller.signal,
          reportProgress(fraction) {
            if (
              disposed ||
              pendingOverview !== work ||
              !Number.isFinite(fraction) ||
              fraction <= overviewProgress ||
              fraction > 1
            )
              return;
            overviewProgress = fraction;
            if (overviewActive) publish({ status: 'running', progress: fraction });
            else if (!stopped) publish(detailState());
          },
        });
      })
      .then(
        (result) => {
          if (disposed || pendingOverview !== work) return;
          pendingOverview = undefined;
          try {
            if (!result || result.framesPerBucket !== framesPerBucket)
              throw new RangeError('Invalid overview resolution');
            validateSpectrogramOverview(metadata, totalFrames, result);
            const buffers = new Set(result.channels.map((channel) => channel.buffer));
            let size = 0;
            for (const buffer of buffers) size += buffer.byteLength;
            if (size > maxOverviewBytes) throw new RangeError('Spectrogram overview exceeds its byte budget');
            overview = result;
            overviewBytes = size;
            publish(overviewActive ? { status: 'ready' } : stopped ? lastState : detailState());
          } catch (error) {
            failed(error);
          }
        },
        (error) => {
          if (disposed || pendingOverview !== work) return;
          pendingOverview = undefined;
          failed(error);
        },
      );
  };
  const pump = () => {
    if (disposed || stopped) {
      return;
    }
    if (overviewActive) {
      pumpOverview();
      return;
    }
    if (prefetchOverview && !overviewPrefetchFailed && target.start < target.endExclusive) pumpOverview();
    if (pending) return;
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
                cacheEvictions++;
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
            publish(detailState());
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
      const previousTarget = target;
      const previousOverviewActive = overviewActive;
      target = Object.freeze({
        start: startTile * framesPerTile,
        endExclusive: Math.min(totalFrames, (startTile + count) * framesPerTile),
      });
      limited = count < last - first;
      overviewActive = limited && loadOverview !== undefined && framesPerBucket !== undefined;
      if (
        !overviewActive &&
        (previousOverviewActive ||
          target.start !== previousTarget.start ||
          target.endExclusive !== previousTarget.endExclusive)
      ) {
        for (let tile = target.start; tile < target.endExclusive; tile += framesPerTile) {
          if (cache.has(tile)) cacheHits++;
          else cacheMisses++;
        }
      }
      for (const [key, entry] of [...cache])
        if (inTarget(key)) {
          cache.delete(key);
          cache.set(key, entry);
        }
      const obsolete = pending && (overviewActive || !inTarget(pending.start)) ? pending : undefined;
      if (obsolete) {
        pending = undefined;
      }
      const obsoleteOverview = !overviewActive && !prefetchOverview ? pendingOverview : undefined;
      if (obsoleteOverview) pendingOverview = undefined;

      const revision = ++generation;
      stopped = false;
      try {
        if (overviewActive) {
          const fraction = pendingOverview ? overviewProgress : 0;
          publish(overview ? { status: 'ready' } : { status: 'running', progress: fraction });
        } else if (count === 0 && last > first) {
          stopped = true;
          publish({ status: 'error', error: new RangeError('Tile exceeds cache budget') });
        } else {
          publish(detailState());
        }
      } finally {
        // Abort listeners can reenter the scheduler. They must observe the newer target.
        obsolete?.controller.abort();
        obsoleteOverview?.controller.abort();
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
      const oldOverview = pendingOverview;
      pending = undefined;
      pendingOverview = undefined;
      try {
        publish({ status: 'cancelled' });
      } finally {
        old?.controller.abort();
        oldOverview?.controller.abort();
      }
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      generation++;
      const old = pending;
      const oldOverview = pendingOverview;
      pending = undefined;
      pendingOverview = undefined;
      cache.clear();
      bytes = 0;
      overview = undefined;
      overviewBytes = 0;
      overviewActive = false;
      snapshot = makeSnapshot();
      old?.controller.abort();
      oldOverview?.controller.abort();
    },
  };
}
