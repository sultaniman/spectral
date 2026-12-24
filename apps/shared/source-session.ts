/** Coordinate decoded analysis and encoded playback sources across replacement requests. */
import { decodeAudio } from '@spectrals/audio-file';
import type { SpectralController } from '@spectrals/controller';
import type { PcmSignal } from '@spectrals/core';
import type { SpectralPlayer } from '@spectrals/player';
import { installSourceAndViewport, startPlaygroundAnalysis } from './analysis.js';
import { createDemoPcm } from './demo-audio.js';
import { createDemoWave } from './playback.js';
import { SAMPLE_NAME } from './workspace.js';

/** Observable state for the currently opening or displayed recording. */
export interface SourceSessionSnapshot {
  readonly fileName: string;
  readonly isOpening: boolean;
  readonly error: string;
}

/** Borrowed dependencies and analysis mode for a source session. */
export interface SourceSessionOptions {
  /** The session borrows both objects; their owner remains responsible for disposal. */
  readonly controller: SpectralController;
  readonly player: SpectralPlayer;
  readonly mode: 'waveform' | 'spectrogram';
  readonly viewportOptions?: (
    pcm: PcmSignal,
  ) => Parameters<SpectralController['setViewportOptions']>[0];
}

/** Replace sources and subscribe to session state; disposal leaves borrowed dependencies owned by the caller. */
export interface SourceSession {
  getSnapshot(): SourceSessionSnapshot;
  subscribe(listener: () => void): () => void;
  loadSample(): void;
  openFile(file: File): Promise<void>;
  /** Fetch an HTTP(S) audio URL and load the returned bytes for analysis and playback. */
  openUrl(address: string): Promise<void>;
  dispose(): void;
}

interface EncodedRecording {
  readonly file: Blob;
  readonly name: string;
}

const sampleId = 'urn:spectral:playground:harmonic-study';
let localSequence = 0;

/** Identify encoded content before decoding, which may detach the input buffer. */
async function encodedSourceId(encoded: ArrayBuffer): Promise<string> {
  try {
    const digest = await globalThis.crypto?.subtle?.digest('SHA-256', encoded);
    if (digest) {
      const hex = Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join('');
      return `urn:spectral:playground:sha256:${hex}`;
    }
  } catch {
    // Digest support can be restricted by the browser or context.
  }

  // The fallback remains scoped to this session and is unique per replacement.
  localSequence++;
  return `urn:spectral:playground:local:${Date.now().toString(36)}-${localSequence.toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/** Preserve useful browser error messages while supplying a fallback for other failures. */
function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof Error ? cause.message : fallback;
}

/** Use a path label without displaying URL parameters in the workspace. */
function urlRecordingName(url: URL): string {
  const name = url.pathname.split('/').at(-1) || url.hostname;
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

/** Coordinate source replacement while borrowing the controller and player from the workspace. */
export function createSourceSession(options: SourceSessionOptions): SourceSession {
  const { controller, player } = options;
  const listeners = new Set<{ listener: () => void }>();
  let snapshot: SourceSessionSnapshot = Object.freeze({
    fileName: '',
    isOpening: false,
    error: '',
  });
  let notifying = false;
  let pending = false;
  let revision = 0;
  let disposed = false;
  let download: AbortController | undefined;

  /** Publish changed state and deliver reentrant notifications without skipping subscribers. */
  function publish(patch: Partial<SourceSessionSnapshot>): void {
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
        // Subscribers added during delivery take part in the next pass.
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
              // Error reporting must not prevent other subscribers from running.
            }
          }
        }
      }
    } finally {
      notifying = false;
    }
  }

  /** Reject stale work after a newer request or disposal. */
  function current(request: number): boolean {
    return !disposed && request === revision;
  }

  /** Invalidate pending work before notifying the download that it was replaced. */
  function replaceRequest(): number {
    const request = ++revision;
    const previous = download;
    download = undefined;
    previous?.abort();
    return request;
  }

  /** Pair encoded playback and decoded analysis while respecting newer replacements. */
  function applySource(
    pcm: PcmSignal,
    encoded: Blob,
    name: string,
    sourceId: string,
    request: number,
  ): void {
    const previous = controller.getSnapshot();
    /** Check whether this replacement still owns the player after synchronous notifications. */
    function ownsReplacement(): boolean {
      // A newer asynchronous request can begin during player notification. Complete
      // this pairing unless a newer replacement has already changed the player.
      if (player.getSnapshot().source !== encoded) return false;

      if (disposed) {
        // If disposal happened inside player notification, release the unfinished pair
        // only while the borrowed controller still holds its prior source.
        const state = controller.getSnapshot();
        if (state.source === previous.source && state.sourceId === previous.sourceId)
          clearPair();

        return false;
      }

      return true;
    }

    try {
      player.setSource(encoded);
      if (!ownsReplacement()) return;

      if (options.mode === 'spectrogram') {
        const viewport = options.viewportOptions?.(pcm);
        if (!ownsReplacement()) return;

        startPlaygroundAnalysis(controller, pcm, viewport, sourceId);
      } else {
        if (
          !installSourceAndViewport(
            controller,
            pcm,
            sourceId,
            () => options.viewportOptions?.(pcm),
            () => !disposed,
          )
        )
          return;
      }

      if (!disposed && player.getSnapshot().source === encoded)
        publish({ fileName: name });
    } catch (cause) {
      // A failure while applying a replacement can invalidate the player's old resource.
      // Clear both sides instead of leaving audio and analysis for different recordings.
      if (current(request) || (!disposed && player.getSnapshot().source === encoded))
        clearPair();
      throw cause;
    }
  }

  /** Clear the matching player and controller sources without removing a newer pair. */
  function clearPair(): void {
    const previous = controller.getSnapshot();
    try {
      player.setSource(undefined);
    } catch {
      // The owner may already have disposed it.
    }

    // Player notifications can synchronously install another recording. Do not
    // clear its controller or filename while unwinding the previous failure.
    const state = controller.getSnapshot();
    if (
      player.getSnapshot().source !== undefined ||
      state.source !== previous.source ||
      state.sourceId !== previous.sourceId
    )
      return;

    try {
      controller.setSource(undefined);
    } catch {
      // The owner may already have disposed it.
    }

    if (
      !disposed &&
      player.getSnapshot().source === undefined &&
      controller.getSnapshot().source === undefined
    ) {
      publish({ fileName: '' });
    }
  }

  /** Replace the current source with the generated sample. */
  function loadSample(): void {
    if (disposed) return;

    const request = replaceRequest();
    if (!current(request)) return;

    publish({ isOpening: false, error: '' });
    if (!current(request)) return;

    try {
      const pcm = createDemoPcm();
      applySource(pcm, createDemoWave(pcm), SAMPLE_NAME, sampleId, request);
    } catch (cause) {
      if (current(request))
        publish({ error: errorMessage(cause, 'Could not load sample') });
    }
  }

  /** Decode the same encoded recording used for playback before replacing the current pair. */
  async function openRecording(
    load: (request: number) => EncodedRecording | Promise<EncodedRecording | undefined>,
    fallbackError: string,
  ): Promise<void> {
    if (disposed) return;

    const request = replaceRequest();
    if (!current(request)) return;

    publish({ isOpening: true, error: '' });
    if (!current(request)) return;

    let context: AudioContext | undefined;
    let failed = false;
    try {
      const recording = await load(request);
      if (!recording || !current(request)) return;

      context = new AudioContext();
      const encoded = await recording.file.arrayBuffer();
      if (!current(request)) return;

      const sourceId = await encodedSourceId(encoded);
      if (!current(request)) return;

      const pcm = await decodeAudio(encoded, context);
      if (current(request))
        applySource(pcm, recording.file, recording.name, sourceId, request);
    } catch (cause) {
      failed = true;
      if (current(request)) publish({ error: errorMessage(cause, fallbackError) });
    } finally {
      if (context) {
        try {
          await context.close();
        } catch (cause) {
          if (!failed && current(request))
            publish({ error: errorMessage(cause, 'Could not close audio context') });
        }
      }

      if (current(request)) publish({ isOpening: false });
    }
  }

  /** Read the response once and retain its Blob for playback and decoding. */
  async function downloadRecording(
    address: string,
    request: number,
  ): Promise<EncodedRecording | undefined> {
    let url: URL | undefined;
    try {
      url = new URL(address.trim());
    } catch {
      // Report invalid URLs through the shared validation error below.
    }

    if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:')) {
      throw new Error('Enter an absolute HTTP or HTTPS audio URL.');
    }

    if (url.username || url.password) {
      throw new Error('Enter an audio URL without a username or password.');
    }

    const operation = new AbortController();
    download = operation;
    try {
      let response: Response;
      try {
        response = await fetch(url.href, { signal: operation.signal });
      } catch {
        throw new Error(
          'Could not fetch audio. Check the URL, network connection, and whether the server allows cross-origin requests (CORS).',
        );
      }

      if (!current(request)) return undefined;

      if (!response.ok) {
        throw new Error(
          `Could not fetch audio (HTTP ${response.status}). Check that the URL is accessible.`,
        );
      }

      let file: Blob;
      try {
        file = await response.blob();
      } catch {
        throw new Error(
          'Could not download the audio. Check your connection and try again.',
        );
      }

      if (!current(request)) return undefined;

      return { file, name: urlRecordingName(url) };
    } finally {
      if (download === operation) download = undefined;
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      if (disposed) return () => {};

      const entry = { listener };
      listeners.add(entry);
      return () => listeners.delete(entry);
    },
    loadSample,
    openFile: (file) =>
      openRecording(() => ({ file, name: file.name }), 'Could not open audio file'),
    openUrl: (address) =>
      openRecording(
        (request) => downloadRecording(address, request),
        'Could not open audio URL',
      ),
    dispose() {
      if (disposed) return;

      disposed = true;
      replaceRequest();
      listeners.clear();
    },
  };
}
