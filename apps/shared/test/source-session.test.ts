/** Exercise source replacement, disposal, and notification races in the shared session. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createController } from '@spectrals/controller';
import type { PcmSignal } from '@spectrals/core';
import type { SpectralPlayer } from '@spectrals/player';
import { createSourceSession, type SourceSessionOptions } from '../source-session.js';

const mocks = vi.hoisted(() => ({ decode: vi.fn(), executor: vi.fn(() => vi.fn()) }));
vi.mock('@spectrals/audio-file', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@spectrals/audio-file')>()),
  decodeAudio: mocks.decode,
}));
vi.mock('@spectrals/workers', () => ({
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

function stubAudioContext() {
  const close = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal(
    'AudioContext',
    class {
      close = close;
    },
  );
  return close;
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

  it('downloads once and uses the same bytes and identity for analysis and playback', async () => {
    const close = stubAudioContext();
    mocks.decode.mockResolvedValue(pcm);
    const bytes = Uint8Array.of(0);
    const response = new Response(bytes, { headers: { 'Content-Type': 'audio/wav' } });
    const fetch = vi.fn().mockResolvedValue(response);
    vi.stubGlobal('fetch', fetch);
    const { session, controller, player } = setup();
    await session.openFile(file('local.wav'));
    const sourceId = controller.getSnapshot().sourceId;

    const address =
      'https://audio.example.test/folder/Field%20recording.wav?token=secret';
    await session.openUrl(` ${address} `);

    expect(fetch).toHaveBeenCalledExactlyOnceWith(address, {
      signal: expect.any(AbortSignal),
    });
    expect(mocks.decode).toHaveBeenLastCalledWith(bytes.buffer, expect.anything());
    const encoded = player.getSnapshot().source;
    expect(encoded).toBeInstanceOf(Blob);
    expect((encoded as Blob).type).toBe('audio/wav');
    expect(await (encoded as Blob).arrayBuffer()).toEqual(bytes.buffer);
    expect(controller.getSnapshot().sourceId).toBe(sourceId);
    expect(controller.getSnapshot().source).toBe(pcm);
    expect(session.getSnapshot()).toEqual({
      fileName: 'Field recording.wav',
      isOpening: false,
      error: '',
    });
    expect(close).toHaveBeenCalledTimes(2);
  });

  it.each([
    '/recording.wav',
    'file:///recording.wav',
    'https://user:pass@audio.example.test/a.wav',
  ])('rejects invalid or credentialed URL %s before fetching', async (address) => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const { session } = setup();

    await session.openUrl(address);

    expect(fetch).not.toHaveBeenCalled();
    expect(session.getSnapshot()).toMatchObject({
      isOpening: false,
      error: expect.stringMatching(/^Enter an /),
    });
  });

  it('reports HTTP, network and decode failures without replacing the current pair', async () => {
    const close = stubAudioContext();
    const interrupted = new Response();
    vi.spyOn(interrupted, 'blob').mockRejectedValue(new Error('Interrupted body'));
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(interrupted)
      .mockResolvedValueOnce(new Response('not audio'));
    vi.stubGlobal('fetch', fetch);
    mocks.decode.mockRejectedValue(new Error('Web Audio could not decode the file'));
    const { session, controller, player } = setup();
    session.loadSample();
    const previousPcm = controller.getSnapshot().source;
    const previousEncoded = player.getSnapshot().source;
    const address = 'https://audio.example.test/recording.wav?token=secret';

    for (const error of [
      /HTTP 404/,
      /network connection.*CORS/,
      /Could not download/,
      /could not decode/,
    ]) {
      await session.openUrl(address);
      expect(session.getSnapshot()).toMatchObject({
        fileName: 'Harmonic study.wav',
        isOpening: false,
        error: expect.stringMatching(error),
      });
      expect(session.getSnapshot().error).not.toContain('secret');
      expect(controller.getSnapshot().source).toBe(previousPcm);
      expect(player.getSnapshot().source).toBe(previousEncoded);
    }

    expect(mocks.decode).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
  });

  it('aborts replaced fetches and ignores stale responses', async () => {
    stubAudioContext();
    mocks.decode.mockResolvedValue(pcm);
    const first = deferred<Response>();
    const fetch = vi
      .fn<(address: string, options: { signal: AbortSignal }) => Promise<Response>>()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(new Response(Uint8Array.of(2)));
    vi.stubGlobal('fetch', fetch);
    const { session, player } = setup();

    const opening = session.openUrl('https://audio.example.test/old.wav');
    const signal = fetch.mock.calls[0][1].signal;
    expect(session.getSnapshot().isOpening).toBe(true);
    await session.openUrl('https://audio.example.test/latest.wav');
    expect(signal.aborted).toBe(true);
    first.resolve(new Response(Uint8Array.of(1)));
    await opening;

    expect(mocks.decode).toHaveBeenCalledExactlyOnceWith(
      Uint8Array.of(2).buffer,
      expect.anything(),
    );
    expect(player.setSource).toHaveBeenCalledOnce();
    expect(session.getSnapshot()).toEqual({
      fileName: 'latest.wav',
      isOpening: false,
      error: '',
    });
  });

  it.each(['sample', 'file', 'dispose'] as const)(
    'aborts an in-flight response body on %s and ignores a stale download error',
    async (replacement) => {
      stubAudioContext();
      mocks.decode.mockResolvedValue(pcm);
      const body = deferred<Blob>();
      const response = new Response();
      const readBody = vi.spyOn(response, 'blob').mockReturnValue(body.promise);
      const fetch = vi
        .fn<(address: string, options: { signal: AbortSignal }) => Promise<Response>>()
        .mockResolvedValue(response);
      vi.stubGlobal('fetch', fetch);
      const { session, player } = setup();
      const opening = session.openUrl('https://audio.example.test/pending.wav');
      await vi.waitFor(() => expect(readBody).toHaveBeenCalledOnce());

      if (replacement === 'sample') session.loadSample();
      else if (replacement === 'file') await session.openFile(file('local.wav'));
      else session.dispose();

      expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
      const previous = session.getSnapshot();
      body.reject(new Error('Interrupted body'));
      await opening;

      expect(session.getSnapshot()).toBe(previous);
      expect(player.setSource).toHaveBeenCalledTimes(replacement === 'dispose' ? 0 : 1);
      expect(mocks.decode).toHaveBeenCalledTimes(replacement === 'file' ? 1 : 0);
    },
  );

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
