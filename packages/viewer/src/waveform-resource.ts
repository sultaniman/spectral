/** Loads and caches waveform envelopes for the current view. */

import type { ControllerSource } from '@spectrals/controller';
import type { WaveformEnvelopeResult } from '@spectrals/core';
import { waveformFrameRange, type NumericRange } from '@spectrals/visualization';
import { extractWaveformEnvelope } from '@spectrals/workers';

const detailPixelsPerBucket = 4;
const overviewBucketCount = 2048;
const detailDebounceMs = 80;

/** Live inputs for one waveform plot. Sources, loaders and supplied envelopes are borrowed. */
export interface WaveformResourceInput {
  readonly source: ControllerSource | undefined;
  readonly sourceId?: string;
  readonly timeRange: NumericRange | undefined;
  readonly width: number;
  readonly height: number;
  readonly channelIndex: number | undefined;
  readonly disposed?: boolean;
  readonly envelope?: WaveformEnvelopeResult;
  readonly loadEnvelope?: typeof extractWaveformEnvelope;
}

/** The selected envelope can remain available while a more precise one is being prepared. */
export interface WaveformResourceSnapshot {
  readonly status: 'idle' | 'running' | 'ready' | 'cancelled' | 'error';
  readonly pending: boolean;
  readonly envelope?: WaveformEnvelopeResult;
  /** Whole recording data retained for projection while navigating out of a detailed range. */
  readonly overview?: WaveformEnvelopeResult;
  readonly isPreview: boolean;
  readonly progress?: number;
  readonly error?: unknown;
}

/** Expose a waveform envelope snapshot and its request lifecycle. */
export interface WaveformResource {
  getSnapshot(): WaveformResourceSnapshot;
  subscribe(listener: () => void): () => void;
  /** Reconcile the current inputs. Call when the source, viewport, geometry or options change. */
  update(): void;
  /** Start the current request again, including after an error or cancellation. */
  retry(): void;
  /** Cancel pending work; an unchanged request stays cancelled until retried. */
  cancel(): void;
  dispose(): void;
}

/** Provide live plot inputs and an error observer for an envelope resource. */
export interface WaveformResourceOptions {
  /**
   * Read live inputs. When requested, measure current geometry rather than using the last
   * rendered size, so completions can be checked before the next resize frame.
   */
  readonly getInput: (freshGeometry?: boolean) => WaveformResourceInput;
  readonly onError?: (error: unknown) => void;
}

interface Request {
  readonly input: WaveformResourceInput;
  readonly range?: { readonly startFrame: number; readonly endFrame: number };
  readonly bucketCount: number;
  readonly key: readonly unknown[];
  readonly inputKey: readonly unknown[];
}

const idle: WaveformResourceSnapshot = Object.freeze({
  status: 'idle',
  pending: false,
  isPreview: false,
});

/** Compare request identities by component value rather than array identity. */
function sameKey(
  a: readonly unknown[] | undefined,
  b: readonly unknown[] | undefined,
): boolean {
  return (
    a === b ||
    (!!a && !!b && a.length === b.length && a.every((value, i) => value === b[i]))
  );
}

/** Derive an envelope request key and bounded range from current plot inputs. */
function describe(input: WaveformResourceInput): Request | undefined {
  const {
    source,
    timeRange,
    width,
    height,
    channelIndex,
    envelope,
    loadEnvelope,
    sourceId,
  } = input;

  if (
    input.disposed ||
    !timeRange ||
    !Number.isFinite(timeRange.min) ||
    !Number.isFinite(timeRange.max) ||
    timeRange.min >= timeRange.max ||
    !Number.isFinite(timeRange.max - timeRange.min) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    channelIndex === undefined
  )
    return undefined;

  // PCM requests cover the visible cells. Range-readable sources use one overview for navigation.
  const range =
    source && 'channels' in source ? waveformFrameRange(source, timeRange) : undefined;
  const bucketCount = range
    ? Math.max(1, Math.floor(width / detailPixelsPerBucket))
    : overviewBucketCount;
  const inputKey = [source, sourceId, envelope, loadEnvelope];

  return {
    input,
    range,
    bucketCount,
    inputKey,
    key: [...inputKey, range?.startFrame, range?.endFrame, bucketCount],
  };
}

/** Check whether an envelope covers a requested time interval. */
function covers(envelope: WaveformEnvelopeResult, timeRange: NumericRange): boolean {
  return (
    envelope.startFrame / envelope.sampleRate <= timeRange.min &&
    envelope.endFrame / envelope.sampleRate >=
      Math.min(timeRange.max, envelope.sourceFrameCount / envelope.sampleRate)
  );
}

/** Check whether an envelope spans the whole source. */
function isOverview(envelope: WaveformEnvelopeResult): boolean {
  return envelope.startFrame === 0 && envelope.endFrame === envelope.sourceFrameCount;
}

/** Report consumer callback failures without changing waveform resource state. */
function reportObserverError(error: unknown): void {
  if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
  else console.error(error);
}

/**
 * Own one plot's extraction, debounce and cache. Snapshots borrow result arrays until the next
 * input change or disposal; the arrays are never modified by the resource.
 */
export function createWaveformResource(
  options: WaveformResourceOptions,
): WaveformResource {
  const listeners = new Set<() => void>();
  let snapshot = idle;
  let request: Request | undefined;
  let cached: WaveformEnvelopeResult | undefined;
  let overview: WaveformEnvelopeResult | undefined;
  let abort: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  // Detach first. Aborting can synchronously invoke custom signal listeners.
  const detach = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    const active = abort;
    abort = undefined;
    return active;
  };

  const selected = (timeRange: NumericRange | undefined) =>
    cached && timeRange && covers(cached, timeRange) ? cached : (overview ?? cached);

  const publish = (next: WaveformResourceSnapshot) => {
    if (
      snapshot.status === next.status &&
      snapshot.pending === next.pending &&
      snapshot.envelope === next.envelope &&
      snapshot.overview === next.overview &&
      snapshot.isPreview === next.isPreview &&
      snapshot.progress === next.progress &&
      snapshot.error === next.error
    )
      return;

    snapshot = Object.freeze(next);

    for (const listener of listeners) {
      try {
        listener();
      } catch (error) {
        reportObserverError(error);
      }
    }
  };

  const publishState = (
    status: WaveformResourceSnapshot['status'],
    timeRange: NumericRange | undefined,
    progress?: number,
    error?: unknown,
  ) => {
    const envelope = selected(timeRange);
    publish({
      status,
      pending: status === 'running',
      envelope,
      overview,
      isPreview: !!envelope && status !== 'ready',
      progress,
      error,
    });
  };

  const current = (expected: Request, signal: AbortSignal) => {
    if (disposed || request !== expected || signal.aborted || abort?.signal !== signal)
      return false;

    const live = describe(options.getInput(true));

    if (sameKey(live?.key, expected.key)) return true;

    // The controller or plot may have changed before its next scheduled draw.
    update(false, true);
    return false;
  };

  const start = (expected: Request) => {
    timer = undefined;

    if (disposed || request !== expected) return;

    const live = describe(options.getInput(true));

    if (!sameKey(live?.key, expected.key)) {
      update(false, true);
      return;
    }

    const source = expected.input.source;

    if (!source) return;

    const active = new AbortController();
    abort = active;
    let progress = 0;

    const fail = (error: unknown) => {
      if (!current(expected, active.signal)) return;

      abort = undefined;
      publishState('error', options.getInput().timeRange, undefined, error);

      try {
        options.onError?.(error);
      } catch (observerError) {
        reportObserverError(observerError);
      }
    };

    try {
      const result = (expected.input.loadEnvelope ?? extractWaveformEnvelope)(
        source,
        { ...expected.range, bucketCount: expected.bucketCount },
        {
          signal: active.signal,
          reportProgress(fraction) {
            if (
              !Number.isFinite(fraction) ||
              fraction <= progress ||
              fraction > 1 ||
              !current(expected, active.signal)
            )
              return;

            progress = fraction;
            publishState('running', options.getInput().timeRange, fraction);
          },
        },
      );

      void Promise.resolve(result).then((envelope) => {
        if (!current(expected, active.signal)) return;

        abort = undefined;
        cached = envelope;
        if (isOverview(envelope)) overview = envelope;
        publishState('ready', options.getInput().timeRange);
      }, fail);
    } catch (error) {
      // Custom loaders may throw before returning, including after a debounce timer fires.
      fail(error);
    }
  };

  /** Reconcile live plot inputs with cached envelopes and pending requests. */
  function update(force = false, freshGeometry = false) {
    if (disposed) return;

    const next = describe(options.getInput(freshGeometry));

    if (!force && sameKey(request?.key, next?.key)) {
      if (next && snapshot !== idle) {
        publishState(
          snapshot.status,
          next.input.timeRange,
          snapshot.progress,
          snapshot.error,
        );
      }

      return;
    }

    const previous = detach();

    try {
      if (!sameKey(request?.inputKey, next?.inputKey)) {
        cached = undefined;
        overview = undefined;
      }

      request = next;

      if (!next) {
        cached = undefined;
        overview = undefined;
        publish(idle);
        return;
      }

      const { source, envelope, loadEnvelope } = next.input;

      if (envelope) {
        cached = envelope;
        overview = isOverview(envelope) ? envelope : undefined;
        publishState('ready', next.input.timeRange);
        return;
      }

      // Sequential sources may already be consumed elsewhere; only an explicit loader can read them.
      if (
        !source ||
        (!loadEnvelope &&
          !('channels' in source) &&
          (!source.seekable || source.frameCount === null))
      ) {
        publishState('idle', next.input.timeRange);
        return;
      }

      publishState('running', next.input.timeRange);
    } finally {
      previous?.abort();
    }

    // Subscribers and abort listeners may synchronously replace or cancel this request.
    if (disposed || request !== next || snapshot.status !== 'running') return;

    if (!force && (cached || overview))
      timer = setTimeout(() => start(next), detailDebounceMs);
    else start(next);
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      if (disposed) return () => {};

      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update: () => update(),
    retry: () => update(true),
    cancel() {
      if (disposed || snapshot.status !== 'running') return;

      const previous = detach();

      try {
        publishState('cancelled', options.getInput().timeRange);
      } finally {
        previous?.abort();
      }
    },
    dispose() {
      if (disposed) return;

      disposed = true;
      const previous = detach();
      request = undefined;
      cached = undefined;
      overview = undefined;
      publish(idle);
      listeners.clear();
      previous?.abort();
    },
  };
}
