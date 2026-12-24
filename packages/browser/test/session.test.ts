/** Verify plot demand, source replacement, and shared playback in the browser session. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AnalysisRequest } from '@spectrals/controller';
import { FakeAudio } from '../../player/test/fake-audio.js';
import { createBrowserSession } from '../src/session.js';

const mocks = vi.hoisted(() => ({
  decode: vi.fn(),
  executor: vi.fn(),
}));

vi.mock('@spectrals/audio-file', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@spectrals/audio-file')>()),
  decodeAudio: mocks.decode,
}));
vi.mock('@spectrals/workers', () => ({
  createWorkerAnalysisExecutor: mocks.executor,
  createWorkerTiledAnalysisProvider: vi.fn(),
}));

const pcm = {
  channels: [new Float32Array(400)],
  frameCount: 400,
  sampleRate: 100,
  precision: 'float32' as const,
  sampleUnit: null,
};

function setup() {
  const media = new FakeAudio();
  const close = vi.fn().mockResolvedValue(undefined);
  const context = vi.fn(function () {
    return { close };
  });
  vi.stubGlobal('Audio', function () {
    return media;
  });
  vi.stubGlobal('AudioContext', context);
  vi.stubGlobal('document', { baseURI: 'https://embed.example.test/host/index.html' });
  mocks.decode.mockResolvedValue(pcm);
  return { session: createBrowserSession(), media, context, close };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe('browser source session', () => {
  it('decodes only for plots, preserves live playback when a plot mounts, and analyzes only with spectrogram demand', async () => {
    const { session, media, context, close } = setup();
    const file = new File([Uint8Array.of(42)], 'clip.wav', { type: 'audio/wav' });
    await session.setSource(file);
    expect(session.player.getSnapshot().source).toBe(file);
    expect(context).not.toHaveBeenCalled();
    expect(mocks.executor).not.toHaveBeenCalled();

    media.metadata(4);
    await session.player.play();
    session.player.seek(1.25);
    const releaseWaveform = session.attachPlot('waveform');
    await vi.waitFor(() => expect(session.controller.getSnapshot().source).toBe(pcm));
    expect(session.player.getSnapshot()).toMatchObject({
      timeSeconds: 1.25,
      playing: true,
    });
    expect(session.controller.getSnapshot().playback).toEqual({
      timeSeconds: 1.25,
      playing: true,
    });
    expect(mocks.decode).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
    expect(mocks.executor).not.toHaveBeenCalled();

    const analyze = vi.fn((request: AnalysisRequest) => {
      expect(request.signal).toBeInstanceOf(AbortSignal);
      return new Promise<never>(() => {});
    });
    mocks.executor.mockReturnValue(analyze);
    const first = session.attachPlot('spectrogram');
    const second = session.attachPlot('spectrogram');
    expect(mocks.executor).toHaveBeenCalledOnce();
    expect(mocks.decode).toHaveBeenCalledOnce();
    const signal = analyze.mock.calls[0][0].signal;
    first();
    first();
    expect(signal.aborted).toBe(false);
    second();
    expect(signal.aborted).toBe(true);
    expect(session.controller.getSnapshot().analysis.status).toBe('cancelled');
    expect(session.controller.getSnapshot().source).toBe(pcm);
    releaseWaveform();
    session.dispose();
  });

  it('clears an orphaned spectrogram error and retries analysis when demand returns', async () => {
    const { session } = setup();
    session.attachPlot('waveform');
    const file = new File([Uint8Array.of(42)], 'clip.wav', { type: 'audio/wav' });
    await session.setSource(file);
    const workerFailure = new Error('Worker failed to load');
    const analyze = vi.fn().mockRejectedValue(workerFailure);
    mocks.executor.mockReturnValue(analyze);

    const release = session.attachPlot('spectrogram');
    await vi.waitFor(() =>
      expect(session.controller.getSnapshot().analysis.status).toBe('error'),
    );
    expect(session.controller.getSnapshot().analysis.error).toBe(workerFailure);
    expect(session.controller.getSnapshot().source).toBe(pcm);
    release();
    expect(session.controller.getSnapshot().analysis.status).toBe('idle');
    expect(session.controller.getSnapshot().source).toBe(pcm);

    const releaseAgain = session.attachPlot('spectrogram');
    await vi.waitFor(() => expect(analyze).toHaveBeenCalledTimes(2));
    await vi.waitFor(() =>
      expect(session.controller.getSnapshot().analysis.status).toBe('error'),
    );
    expect(session.player.getSnapshot().source).toBe(file);
    expect(session.controller.getSnapshot().source).toBe(pcm);
    releaseAgain();
    session.dispose();
  });

  it('resolves a relative URL and decodes the retained playback Blob without another fetch', async () => {
    const { session, context } = setup();
    const bytes = Uint8Array.of(4, 8);
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(bytes, { headers: { 'Content-Type': 'audio/wav' } }),
      );
    vi.stubGlobal('fetch', fetch);
    await session.setSource('../test%20audio.wav?token=private');
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      'https://embed.example.test/test%20audio.wav?token=private',
      {
        signal: expect.any(AbortSignal),
      },
    );
    expect(session.getSnapshot()).toEqual({
      fileName: 'test audio.wav',
      isOpening: false,
      error: '',
    });
    expect(context).not.toHaveBeenCalled();

    const release = session.attachPlot('waveform');
    await vi.waitFor(() => expect(session.controller.getSnapshot().source).toBe(pcm));
    expect(fetch).toHaveBeenCalledOnce();
    expect(mocks.decode).toHaveBeenCalledExactlyOnceWith(bytes.buffer, expect.anything());
    const source = session.player.getSnapshot().source as Blob;
    expect(await source.arrayBuffer()).toEqual(bytes.buffer);
    release();
    session.dispose();
  });

  it('aborts superseded or disposed loads and ignores their responses', async () => {
    const { session } = setup();
    const completions: Array<(value: Response) => void> = [];
    const fetch = vi.fn((url: string, options: { signal: AbortSignal }) => {
      expect(url).not.toBe('');
      options.signal.throwIfAborted();
      return new Promise<Response>((resolve) => completions.push(resolve));
    });
    vi.stubGlobal('fetch', fetch);
    const first = session.setSource('a.wav');
    const second = session.setSource('b.wav');
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    completions[1](new Response(Uint8Array.of(9)));
    await second;
    completions[0](new Response(Uint8Array.of(1)));
    await first;
    expect(session.getSnapshot().fileName).toBe('b.wav');

    const last = session.setSource('c.wav');
    session.dispose();
    expect(fetch.mock.calls[2][1].signal.aborted).toBe(true);
    completions[2](new Response(Uint8Array.of(7)));
    await last;
    expect(session.player.getSnapshot().disposed).toBe(true);
    expect(session.controller.getSnapshot().disposed).toBe(true);
  });

  it('retains both sources after HTTP failure and playback after plot decode failure', async () => {
    const { session, media } = setup();
    session.attachPlot('waveform');
    const original = new File([Uint8Array.of(1)], 'original.wav');
    await session.setSource(original);
    await vi.waitFor(() => expect(session.controller.getSnapshot().source).toBe(pcm));
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 404 })),
    );

    await session.setSource('missing.wav');
    expect(session.getSnapshot()).toMatchObject({
      fileName: 'original.wav',
      isOpening: false,
      error: expect.stringMatching(/HTTP 404/),
    });
    expect(session.player.getSnapshot().source).toBe(original);
    expect(session.controller.getSnapshot().source).toBe(pcm);

    const replacement = new File([Uint8Array.of(2)], 'replacement.wav');
    const decode = Promise.withResolvers<typeof pcm>();
    mocks.decode.mockReturnValueOnce(decode.promise);
    await session.setSource(replacement);
    expect(session.getSnapshot()).toMatchObject({
      fileName: 'replacement.wav',
      isOpening: true,
      error: '',
    });
    expect(session.player.getSnapshot().source).toBe(replacement);
    expect(session.controller.getSnapshot().source).toBeUndefined();
    media.metadata(4);
    await session.player.play();
    expect(session.player.getSnapshot().playing).toBe(true);

    await vi.waitFor(() => expect(mocks.decode).toHaveBeenCalledTimes(2));
    decode.reject(new Error('Web Audio could not decode the file'));
    await vi.waitFor(() =>
      expect(session.getSnapshot()).toMatchObject({
        fileName: 'replacement.wav',
        isOpening: false,
        error: 'Web Audio could not decode the file',
      }),
    );
    expect(session.player.getSnapshot().playing).toBe(true);
    session.dispose();
  });

  it('clears the paired source when the transport loses it during replacement', async () => {
    const { session, media } = setup();
    session.attachPlot('waveform');
    const original = new File([Uint8Array.of(1)], 'original.wav');
    const replacement = new File([Uint8Array.of(2)], 'replacement.wav');
    await session.setSource(original);
    await vi.waitFor(() => expect(session.controller.getSnapshot().source).toBe(pcm));
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockImplementationOnce(() => {
      throw new Error('URL creation failed');
    });
    try {
      await session.setSource(replacement);
      expect(session.player.getSnapshot().source).toBe(original);
      expect(session.controller.getSnapshot().source).toBe(pcm);
      expect(session.getSnapshot().fileName).toBe('original.wav');
    } finally {
      createUrl.mockRestore();
    }

    media.load.mockImplementationOnce(() => {
      throw new Error('Media loading failed');
    });

    await session.setSource(replacement);

    expect(session.getSnapshot()).toEqual({
      fileName: '',
      isOpening: false,
      error: 'Media loading failed',
    });
    expect(session.player.getSnapshot().source).toBeUndefined();
    expect(session.controller.getSnapshot().source).toBeUndefined();
    session.dispose();
  });
});
