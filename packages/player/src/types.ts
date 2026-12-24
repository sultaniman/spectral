/** A browser-playable URL or encoded audio blob. The caller retains the original resource. */
export type PlaybackSource = string | Blob;

/** A source-relative, half-open playback interval in seconds. */
export interface PlaybackRange {
  readonly min: number;
  readonly max: number;
}

/** Describe the player transport lifecycle. */
export type PlayerStatus =
  | 'idle'
  | 'loading'
  | 'paused'
  | 'playing'
  | 'ended'
  | 'error'
  | 'disposed';

/** Expose the current transport state without transferring source ownership. */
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
  readonly playbackRange: PlaybackRange | undefined;
  readonly error: unknown;
  /** A terminal media resource error; replacing the source is required to clear it. */
  readonly sourceError?: MediaError;
  readonly disposed: boolean;
}

/** Configure media creation and subscriber error reporting. */
export interface PlayerOptions {
  /** Creates an audio element owned by this player. */
  readonly createAudio?: () => HTMLAudioElement;
  readonly onSubscriberError?: (error: unknown) => void;
}

/** Control browser playback and subscribe to transport snapshots. */
export interface SpectralPlayer {
  getSnapshot(): PlayerSnapshot;
  subscribe(listener: () => void): () => void;
  setSource(source: PlaybackSource | undefined): void;
  play(): Promise<void>;
  /** Start at the range's beginning. Requires a known media duration. */
  playRange(range: PlaybackRange): Promise<void>;
  /** Apply new bounds without restarting playback already inside them. */
  setPlaybackRange(range: PlaybackRange): void;
  /** Release the current interval without changing playback position or playing state. */
  clearPlaybackRange(): void;
  pause(): void;
  stop(): void;
  seek(timeSeconds: number): void;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  setPlaybackRate(playbackRate: number): void;
  setLoop(loop: boolean): void;
  dispose(): void;
}
