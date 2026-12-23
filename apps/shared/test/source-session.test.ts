/** Exercise source replacement, disposal, and notification races in the shared session. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createController } from '@spectral/controller';
import type { PcmSignal } from '@spectral/core';
import type { SpectralPlayer } from '@spectral/player';
import { createSourceSession, type SourceSessionOptions } from '../source-session.js';

const mocks = vi.hoisted(() => ({ decode: vi.fn(), executor: vi.fn(() => vi.fn()) }));
vi.mock('@spectral/audio-file', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@spectral/audio-file')>()),
  decodeAudio: mocks.decode,
}));
vi.mock('@spectral/workers', () => ({
  createWorkerAnalysisExecutor: mocks.executor,
  createWorkerTiledAnalysisProvider: vi.fn(),
}));

const pcm: PcmSignal = {
  channels: [new Float32Array([0, 0.1])],
  frameCount: 2,
  sampleRate: 24000,
  precision: 'float32',
  sampleUnit: null,
};

/** Create a session with a real controller and observable player stub. */
function setup(
  mode: 'waveform' | 'spectrogram' = 'waveform',
  viewportOptions?: SourceSessionOptions['viewportOptions'],
) {
  const controller = createController();
  let source: Blob | string | undefined;
  const player = {
    setSource: vi.fn((next: Blob | string | undefined) => {
      source = next;
    }),
    getSnapshot: () => ({ source }),
  } as unknown as SpectralPlayer;
  const session = createSourceSession({ controller, player, mode, viewportOptions });
  return { controller, player, session };
}

/** Control asynchronous decode completion order in race tests. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function file(name: string, value = 0): File {
  return { name, arrayBuffer: async () => Uint8Array.of(value).buffer } as File;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('source session', () => {
  it('ignores stale decodes and closes both contexts', async () => {
    const first = deferred<PcmSignal>();
    const second = deferred<PcmSignal>();
    const close = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal(
      'AudioContext',
      class {
        close = close;
      },
    );
    mocks.decode.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { session, controller, player } = setup();

    const old = session.openFile(file('old.wav'));
    await vi.waitFor(() => expect(mocks.decode).toHaveBeenCalledTimes(1));
    const latest = session.openFile(file('latest.wav'));
    await vi.waitFor(() => expect(mocks.decode).toHaveBeenCalledTimes(2));
    second.resolve(pcm);
    await latest;
    first.resolve(pcm);
    await old;

    expect(session.getSnapshot()).toEqual({
      fileName: 'latest.wav',
      isOpening: false,
      error: '',
    });
    expect(controller.getSnapshot().source).toBe(pcm);
    expect(player.setSource).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(2);
  });

  it('uses stable sample and encoded content identities', async () => {
    vi.stubGlobal(
      'AudioContext',
      class {
        close = vi.fn().mockResolvedValue(undefined);
      },
    );
    mocks.decode.mockResolvedValue(pcm);
    const { session, controller } = setup();
    session.loadSample();
    const sampleId = controller.getSnapshot().sourceId;
    await session.openFile(file('same.wav'));
    const firstId = controller.getSnapshot().sourceId;
    await session.openFile(file('renamed.wav'));
    const secondId = controller.getSnapshot().sourceId;
    await session.openFile(file('same.wav', 1));
    const differentId = controller.getSnapshot().sourceId;
    session.loadSample();

    expect(sampleId).toBe('urn:spectral:playground:harmonic-study');
    expect(controller.getSnapshot().sourceId).toBe(sampleId);
    expect(firstId).toBe(
      'urn:spectral:playground:sha256:6e340b9cffb37a989ca544e6bb780a2c78901d3fb33738768511a30617afa01d',
    );
    expect(secondId).toBe(firstId);
    expect(differentId).not.toBe(firstId);
  });

  it('uses distinct session identities when browser digest support is unavailable', async () => {
    vi.stubGlobal('crypto', {});
    vi.stubGlobal(
      'AudioContext',
      class {
        close = vi.fn().mockResolvedValue(undefined);
      },
    );
    mocks.decode.mockResolvedValue(pcm);
    const { session, controller } = setup();
    await session.openFile(file('same.wav'));
    const firstId = controller.getSnapshot().sourceId;
    await session.openFile(file('same.wav'));

    expect(firstId).toMatch(/^urn:spectral:playground:local:/);
    expect(controller.getSnapshot().sourceId).not.toBe(firstId);
  });

  it('does not decode after a stale digest finishes', async () => {
    const digest = deferred<ArrayBuffer>();
    const callDigest = vi.fn(() => digest.promise);
    const close = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('crypto', { subtle: { digest: callDigest } });
    vi.stubGlobal(
      'AudioContext',
      class {
        close = close;
      },
    );
    const { session, controller, player } = setup();

    const opening = session.openFile(file('late.wav'));
    await vi.waitFor(() => expect(callDigest).toHaveBeenCalledOnce());
    session.loadSample();
    digest.resolve(new ArrayBuffer(32));
    await opening;

    expect(mocks.decode).not.toHaveBeenCalled();
    expect(controller.getSnapshot().sourceId).toBe(
      'urn:spectral:playground:harmonic-study',
    );
    expect(player.setSource).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledOnce();
  });

  it('leaves the existing pair intact on decode failure and reports the error', async () => {
    const close = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal(
      'AudioContext',
      class {
        close = close;
      },
    );
    mocks.decode.mockRejectedValue(new Error('decode failed'));
    const { session, controller, player } = setup();
    session.loadSample();
    const previous = controller.getSnapshot().source;
    await session.openFile(file('bad.wav'));

    expect(session.getSnapshot()).toEqual({
      fileName: 'Harmonic study.wav',
      isOpening: false,
      error: 'decode failed',
    });
    expect(controller.getSnapshot().source).toBe(previous);
    expect(player.setSource).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledOnce();
  });

  it('clears both sides if applying a replacement fails', async () => {
    vi.stubGlobal(
      'AudioContext',
      class {
        close = vi.fn().mockResolvedValue(undefined);
      },
    );
    mocks.decode.mockResolvedValue(pcm);
    const { session, controller, player } = setup();
    session.loadSample();
    vi.mocked(player.setSource).mockImplementationOnce(() => {
      throw new Error('player failed');
    });
    await session.openFile(file('bad.wav'));

    expect(session.getSnapshot()).toEqual({
      fileName: '',
      isOpening: false,
      error: 'player failed',
    });
    expect(controller.getSnapshot().source).toBeUndefined();
    expect(player.setSource).toHaveBeenLastCalledWith(undefined);
  });

  it('invalidates pending work on disposal without disposing borrowed objects', async () => {
    const pending = deferred<PcmSignal>();
    const close = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal(
      'AudioContext',
      class {
        close = close;
      },
    );
    mocks.decode.mockReturnValue(pending.promise);
    const { session, controller, player } = setup();
    const notify = vi.fn();
    session.subscribe(notify);
    const opening = session.openFile(file('late.wav'));
    await vi.waitFor(() => expect(mocks.decode).toHaveBeenCalledOnce());
    session.dispose();
    pending.resolve(pcm);
    await opening;

    expect(notify).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().source).toBeUndefined();
    expect(player.setSource).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
  });

  it('continues pairing when a player subscriber starts a newer asynchronous open', async () => {
    const pending = deferred<PcmSignal>();
    vi.stubGlobal(
      'AudioContext',
      class {
        close = vi.fn().mockResolvedValue(undefined);
      },
    );
    mocks.decode.mockReturnValue(pending.promise);
    const { session, controller, player } = setup();
    const setSource = vi.mocked(player.setSource).getMockImplementation()!;
    let opening: Promise<void> | undefined;
    vi.mocked(player.setSource).mockImplementationOnce((source) => {
      setSource(source);
      opening = session.openFile(file('new.wav'));
    });
    session.loadSample();
    await vi.waitFor(() => expect(mocks.decode).toHaveBeenCalledOnce());
    expect(controller.getSnapshot().source).toBeDefined();
    expect(session.getSnapshot().fileName).toBe('Harmonic study.wav');
    expect(session.getSnapshot().isOpening).toBe(true);
    pending.reject(new Error('decode failed'));
    await opening;
    expect(controller.getSnapshot().source).toBeDefined();
    expect(player.getSnapshot().source).toBeDefined();
    expect(session.getSnapshot().error).toBe('decode failed');
  });

  it('isolates throwing subscribers and retains snapshots when state is unchanged', () => {
    const { session, controller } = setup();
    const report = vi.fn();
    vi.stubGlobal('reportError', report);
    const notified = vi.fn();
    session.subscribe(() => {
      throw new Error('listener failed');
    });
    session.subscribe(notified);
    const before = session.getSnapshot();
    session.loadSample();
    expect(before).not.toBe(session.getSnapshot());
    expect(controller.getSnapshot().source).toBeDefined();
    expect(notified).toHaveBeenCalled();
    expect(report).toHaveBeenCalled();
    const after = session.getSnapshot();
    // No listener is notified for a repeated no-op state update.
    session.dispose();
    session.loadSample();
    expect(session.getSnapshot()).toBe(after);
  });

  it('does not start stale analysis when a source listener replaces the source', () => {
    const { session, controller } = setup('spectrogram');
    let replaced = false;
    controller.subscribe(() => {
      if (!replaced && controller.getSnapshot().source) {
        replaced = true;
        session.loadSample();
      }
    });
    session.loadSample();
    expect(mocks.executor).toHaveBeenCalledTimes(1);
    controller.dispose();
  });

  it('does not apply a stale waveform viewport after a source listener replaces the source', () => {
    const viewport = vi.fn(() => ({ frequencyScale: 'linear' as const }));
    const { session, controller } = setup('waveform', viewport);
    let replaced = false;
    controller.subscribe(() => {
      if (!replaced && controller.getSnapshot().source) {
        replaced = true;
        session.loadSample();
      }
    });
    session.loadSample();
    expect(viewport).toHaveBeenCalledTimes(1);
  });

  it('does not start stale spectrogram analysis after a viewport callback replaces the source', () => {
    let replaced = false;
    const viewport = vi.fn(() => {
      if (!replaced) {
        replaced = true;
        session.loadSample();
      }
      return { frequencyScale: 'linear' as const };
    });
    const { session, controller } = setup('spectrogram', viewport);

    session.loadSample();

    expect(viewport).toHaveBeenCalledTimes(2);
    expect(mocks.executor).toHaveBeenCalledTimes(1);
    controller.dispose();
  });

  it('does not clear a newer recording installed during failure cleanup', async () => {
    vi.stubGlobal(
      'AudioContext',
      class {
        close = vi.fn().mockResolvedValue(undefined);
      },
    );
    mocks.decode.mockResolvedValue(pcm);
    const { session, controller, player } = setup();
    session.loadSample();
    const setSource = vi.mocked(player.setSource).getMockImplementation()!;
    vi.mocked(player.setSource).mockImplementationOnce(() => {
      throw new Error('player failed');
    });
    vi.mocked(player.setSource).mockImplementationOnce((source) => {
      setSource(source);
      session.loadSample();
    });
    await session.openFile(file('bad.wav'));
    expect(controller.getSnapshot().source).toBeDefined();
    expect(player.getSnapshot().source).toBeDefined();
    expect(session.getSnapshot().fileName).toBe('Harmonic study.wav');
    expect(session.getSnapshot().error).toBe('');
  });

  it('clears an unfinished pair if the session is disposed during player replacement', () => {
    const { session, controller, player } = setup();
    session.loadSample();
    const setSource = vi.mocked(player.setSource).getMockImplementation()!;
    vi.mocked(player.setSource).mockImplementationOnce((source) => {
      setSource(source);
      session.dispose();
    });
    session.loadSample();
    expect(controller.getSnapshot().source).toBeUndefined();
    expect(player.getSnapshot().source).toBeUndefined();
  });

  it('creates independent analysis executors for separate workspaces', () => {
    const first = setup('spectrogram');
    const second = setup('spectrogram');
    first.session.loadSample();
    second.session.loadSample();

    expect(mocks.executor).toHaveBeenCalledTimes(2);
    expect(mocks.executor.mock.results[0].value).not.toBe(
      mocks.executor.mock.results[1].value,
    );
    expect(first.controller.getSnapshot().source).not.toBe(
      second.controller.getSnapshot().source,
    );
    first.controller.dispose();
    second.controller.dispose();
  });
});
