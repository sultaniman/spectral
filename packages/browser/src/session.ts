/** Coordinate the transport and demand-driven plot analysis for one recording. */
import { createPcmSource, decodeAudio } from '@spectrals/audio-file';
import {
  createController,
  type ControllerSource,
  type SpectralController,
} from '@spectrals/controller';
import { connectPlayer, createPlayer, type SpectralPlayer } from '@spectrals/player';
import {
  createWorkerAnalysisExecutor,
  createWorkerTiledAnalysisProvider,
  type SpectrogramAnalysisPlan,
} from '@spectrals/workers';

/** State shared by controls that open a recording. Plot progress comes from the controller. */
export interface BrowserSessionSnapshot {
  readonly fileName: string;
  readonly isOpening: boolean;
  readonly error: string;
}

/** Own the player, controller, and encoded recording shared by mounted views. */
export interface BrowserSession {
  readonly player: SpectralPlayer;
  readonly controller: SpectralController;
  getSnapshot(): BrowserSessionSnapshot;
  subscribe(listener: () => void): () => void;
  /** Open a recording for playback. Plot decoding continues independently. */
  setSource(source: Blob | string | URL): Promise<void>;
  /** Request plot data until the returned release callback is called. */
  attachPlot(kind: 'waveform' | 'spectrogram'): () => void;
  dispose(): void;
}

interface PlotSource {
  readonly source: ControllerSource;
  readonly sourceId: string;
  readonly tiles?: { readonly framesPerTile: number; readonly maxTiles: number };
}

interface Recording {
  readonly blob: Blob;
  readonly name: string;
  plots?: PlotSource;
  decoding?: boolean;
}

const bytesPerMiB = 1024 ** 2;
const analysisBudgetBytes = 64 * bytesPerMiB;
const preferredFramesPerTile = 256;
const maxCachedTiles = 16;

const windowLength = 1024;
const hopSize = windowLength / 4; // 75% overlap.
// A full-scale bin-centered sinusoid has magnitude windowLength / 4 with a periodic Hann window.
const fullScaleTonePower = (windowLength / 4) ** 2;
const spectrogramFloorDb = -80;
const plan = {
  output: 'power',
  stft: {
    fftSize: windowLength,
    windowLength,
    hopSize,
    window: 'hann-periodic',
    precision: 'float32',
  },
  decibels: { reference: fullScaleTonePower, floorDb: spectrogramFloorDb },
  execution: { maxOutputBytes: analysisBudgetBytes },
} as const satisfies SpectrogramAnalysisPlan;

let nextLocalSourceId = 0;

async function recordingId(bytes: ArrayBuffer): Promise<string> {
  try {
    const digest = await globalThis.crypto?.subtle?.digest('SHA-256', bytes);
    if (digest) {
      const hex = Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join('');
      return `urn:spectral:playground:sha256:${hex}`;
    }
  } catch {
    // A missing digest should not prevent loading a recording.
  }

  return `urn:spectral:browser:local:${Date.now()}:${++nextLocalSourceId}`;
}

async function loadRecording(
  input: Blob | string | URL,
  signal: AbortSignal,
): Promise<Recording> {
  if (typeof input !== 'string' && 'arrayBuffer' in input) {
    const name = 'name' in input && typeof input.name === 'string' ? input.name : '';
    return { blob: input, name: name || 'Audio recording' };
  }

  let url: URL | undefined;
  const address = String(input).trim();
  try {
    if (address) url = new URL(address, document.baseURI);
  } catch {
    // Use the same error for malformed addresses and unsupported schemes.
  }

  if (
    !url ||
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.username ||
    url.password
  ) {
    throw new Error('Enter an HTTP or HTTPS audio URL without a username or password.');
  }

  let response: Response;
  try {
    response = await fetch(url.href, { signal });
  } catch {
    throw new Error(
      'Could not fetch audio. Check the URL, connection, and server CORS settings.',
    );
  }

  signal.throwIfAborted();
  if (!response.ok) throw new Error(`Could not fetch audio (HTTP ${response.status}).`);

  let blob: Blob;
  try {
    blob = await response.blob();
  } catch {
    throw new Error('Could not download the audio. Check your connection and try again.');
  }

  signal.throwIfAborted();

  const name = url.pathname.split('/').at(-1) || url.hostname;
  try {
    return { blob, name: decodeURIComponent(name) };
  } catch {
    return { blob, name };
  }
}

/** Decode the selected recording and admit dense analysis only within its result budget. */
async function decodePlots(
  blob: Blob,
  current: () => boolean,
): Promise<PlotSource | undefined> {
  const bytes = await blob.arrayBuffer();
  if (!current()) return undefined;

  const sourceId = await recordingId(bytes);
  if (!current()) return undefined;

  const context = new AudioContext();
  try {
    const pcm = await decodeAudio(bytes, context);
    if (!current()) return undefined;

    const { fftSize, hopSize } = plan.stft;
    const frames = Math.ceil(pcm.frameCount / hopSize);
    const scalarFrameBytes =
      (fftSize / 2 + 1) * pcm.channels.length * Float32Array.BYTES_PER_ELEMENT;
    const complexFrameBytes = scalarFrameBytes * 2;
    if (frames * complexFrameBytes <= analysisBudgetBytes)
      return { source: pcm, sourceId };

    const framesPerTile = Math.min(
      preferredFramesPerTile,
      Math.floor(analysisBudgetBytes / complexFrameBytes),
    );
    const maxTiles = Math.min(
      maxCachedTiles,
      Math.floor(analysisBudgetBytes / (framesPerTile * scalarFrameBytes)),
    );
    return {
      source: createPcmSource(pcm),
      sourceId,
      tiles: { framesPerTile, maxTiles },
    };
  } finally {
    await context.close().catch(() => undefined);
  }
}

/** Open encoded audio immediately for playback and decode it only when a plot needs PCM. */
export function createBrowserSession(): BrowserSession {
  const player = createPlayer();
  const controller = createController();
  const connect = () =>
    connectPlayer(player, controller, { followPlayback: true, followSelection: true });
  let disconnect = connect();
  let recording: Recording | undefined;
  let request: AbortController | undefined;
  let disposed = false;
  const demand = { waveform: 0, spectrogram: 0 };
  const wantsPlots = () => demand.waveform + demand.spectrogram > 0;
  const listeners = new Set<{ listener: () => void }>();
  let snapshot: BrowserSessionSnapshot = Object.freeze({
    fileName: '',
    isOpening: false,
    error: '',
  });
  let notifying = false;
  let pending = false;

  function publish(patch: Partial<BrowserSessionSnapshot>): void {
    if (disposed) return;
    const next = { ...snapshot, ...patch };
    if (
      next.fileName === snapshot.fileName &&
      next.isOpening === snapshot.isOpening &&
      next.error === snapshot.error
    )
      return;

    snapshot = Object.freeze(next);
    pending = true;
    if (notifying) return;

    notifying = true;
    try {
      while (pending) {
        pending = false;
        // Snapshot listeners so subscribers added during notification wait for the next pass.
        for (const entry of Array.from(listeners)) {
          if (!listeners.has(entry)) continue;
          try {
            entry.listener();
          } catch (error) {
            try {
              if (typeof globalThis.reportError === 'function')
                globalThis.reportError(error);
              else console.error(error);
            } catch {
              // Keep delivering snapshot changes if error reporting fails.
            }
          }
        }
      }
    } finally {
      notifying = false;
    }
  }

  function report(error: unknown): void {
    publish({ error: error instanceof Error ? error.message : 'Could not open audio.' });
  }

  /** Pair the stores without resetting playback when PCM arrives for the current transport. */
  function updateSources(apply: () => void): void {
    disconnect();
    try {
      apply();
    } finally {
      if (!disposed) disconnect = connect();
    }
  }

  function usePlotSource(target: Recording, plots: PlotSource): void {
    const current = () => !disposed && !request && recording === target && wantsPlots();
    if (!current()) return;
    const existing = controller.getSnapshot();
    if (existing.source !== plots.source || existing.sourceId !== plots.sourceId) {
      updateSources(() => controller.setSource(plots.source, plots.sourceId));
    }

    if (!current() || !demand.spectrogram) return;
    const state = controller.getSnapshot();
    if (
      state.source !== plots.source ||
      state.analysis.status === 'running' ||
      state.result ||
      state.tiled
    )
      return;

    if (plots.tiles) {
      if (plots.tiles.framesPerTile < 1 || plots.tiles.maxTiles < 1)
        throw new RangeError(
          'A single spectrogram frame exceeds the analysis memory budget.',
        );

      controller.startTiledAnalysis({
        ...plots.tiles,
        maxBytes: analysisBudgetBytes,
        provider: createWorkerTiledAnalysisProvider(plan),
        overview: { prefetch: true },
      });
    } else {
      // The controller reports rejected worker analyses in its snapshot.
      void controller.analyze(createWorkerAnalysisExecutor(plan)).catch(() => undefined);
    }
  }

  function refreshPlots(): void {
    const target = recording;
    if (disposed || request || !target || !wantsPlots()) return;
    if (target.plots) {
      try {
        usePlotSource(target, target.plots);
      } catch (error) {
        if (!request && recording === target) report(error);
      }

      return;
    }

    if (target.decoding) return;

    target.decoding = true;
    const current = () => !disposed && recording === target;
    publish({ isOpening: true });
    void (async () => {
      let interrupted = false;
      try {
        if (!current()) return;
        const plots = await decodePlots(target.blob, () => current() && wantsPlots());
        if (!plots || !current()) {
          interrupted = true;
          return;
        }

        target.plots = plots;
        usePlotSource(target, plots);
      } catch (error) {
        if (current() && !request && wantsPlots()) report(error);
      } finally {
        target.decoding = false;
        if (current() && !request) {
          publish({ isOpening: false });
          if (interrupted) refreshPlots();
        }
      }
    })();
  }

  return {
    player,
    controller,
    getSnapshot: () => snapshot,
    subscribe(listener) {
      if (disposed) return () => {};
      const entry = { listener };
      listeners.add(entry);
      return () => listeners.delete(entry);
    },
    async setSource(source) {
      if (disposed) return;
      const operation = new AbortController();
      const previous = request;
      request = operation;
      previous?.abort();
      const current = () => !disposed && request === operation;
      if (!current()) return;

      publish({ isOpening: true, error: '' });
      try {
        if (!current()) return;
        const next = await loadRecording(source, operation.signal);
        if (!current()) return;

        updateSources(() => {
          const previousSource = player.getSnapshot().source;
          try {
            player.setSource(next.blob);
          } catch (error) {
            if (!disposed && player.getSnapshot().source !== previousSource) {
              recording = undefined;
              controller.setSource(undefined);
              publish({ fileName: '' });
            }

            throw error;
          }

          if (disposed) return;

          recording = next;
          controller.setSource(undefined);
        });
        if (!disposed && recording === next) publish({ fileName: next.name });
      } catch (error) {
        if (current()) report(error);
      } finally {
        if (current()) {
          request = undefined;
          refreshPlots();
          if (!request) publish({ isOpening: recording?.decoding === true });
        }
      }
    },
    attachPlot(kind) {
      if (disposed) return () => {};
      demand[kind]++;
      refreshPlots();

      let attached = true;
      return () => {
        if (!attached || disposed) return;
        attached = false;
        demand[kind]--;
        if (kind !== 'spectrogram' || demand.spectrogram) return;

        const { analysis, tiled } = controller.getSnapshot();
        if (tiled || analysis.status === 'error') controller.setResult(undefined);
        else if (analysis.status === 'running') controller.cancel();
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      request?.abort();
      request = undefined;
      recording = undefined;
      listeners.clear();
      disconnect();
      player.dispose();
      controller.dispose();
    },
  };
}
