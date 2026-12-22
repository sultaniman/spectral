/** A browser-playable URL or encoded audio blob. The caller retains the original resource. */
export type PlaybackSource = string | Blob;

export type PlayerStatus = 'idle' | 'loading' | 'paused' | 'playing' | 'ended' | 'error' | 'disposed';

export interface PlayerSnapshot {
  readonly source: PlaybackSource | undefined;
  readonly status: PlayerStatus;
  readonly timeSeconds: number;
  readonly durationSeconds: number | undefined;
  readonly playing: boolean;
  readonly seeking: boolean;
  readonly volume: number;
  readonly muted: boolean;
  readonly playbackRate: number;
  readonly loop: boolean;
  readonly error: unknown;
  readonly disposed: boolean;
}

export interface PlayerOptions {
  /** Creates an audio element owned by this player. */
  readonly createAudio?: () => HTMLAudioElement;
  readonly onSubscriberError?: (error: unknown) => void;
}

export interface SpectralPlayer {
  getSnapshot(): PlayerSnapshot;
  subscribe(listener: () => void): () => void;
  setSource(source: PlaybackSource | undefined): void;
  play(): Promise<void>;
  pause(): void;
  stop(): void;
  seek(timeSeconds: number): void;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  setPlaybackRate(playbackRate: number): void;
  setLoop(loop: boolean): void;
  dispose(): void;
}
