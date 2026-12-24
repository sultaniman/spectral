import type { JSX } from '@solidjs/web';
/** Borrowed player context and native transport subscriptions. */
import {
  createContext,
  createEffect,
  createMemo,
  createSignal,
  useContext,
  type Accessor,
} from 'solid-js';
import type { PlayerSnapshot, SpectralPlayer } from '@spectrals/player';

const PlayerContext = createContext<Accessor<SpectralPlayer> | null>(null);

/** A borrowed transport can be composed alongside SpectralProvider. */
export function PlayerProvider(props: {
  player: SpectralPlayer;
  children: JSX.Element;
}): JSX.Element {
  return <PlayerContext value={() => props.player}>{props.children}</PlayerContext>;
}

/** Resolve an explicitly supplied player or the nearest provider. */
export function usePlayer(
  player?: Accessor<SpectralPlayer | undefined>,
): Accessor<SpectralPlayer> {
  const context = useContext(PlayerContext);
  return () => {
    const current = player?.() ?? context?.();
    if (!current) throw new Error('A SpectralPlayer or PlayerProvider is required');
    return current;
  };
}

/** Create a reactive accessor for the complete player snapshot. */
export function createPlayerSnapshot(
  player?: Accessor<SpectralPlayer>,
): Accessor<PlayerSnapshot> {
  const current = usePlayer(player);
  const [revision, setRevision] = createSignal(0);
  const snapshot = createMemo(() => {
    revision();
    return current().getSnapshot();
  });

  // Resubscribe when the borrowed player changes and release the old subscription.
  createEffect(
    () => current(),
    (instance) => {
      const unsubscribe = instance.subscribe(() => setRevision((value) => value + 1));
      setRevision((value) => value + 1);
      return unsubscribe;
    },
  );
  return snapshot;
}

/** Subscribe to one player value; equal selections retain their previous identity. */
export function createPlayerSelector<Selection>(
  selector: (snapshot: PlayerSnapshot) => Selection,
  equals: (previous: Selection, next: Selection) => boolean = Object.is,
  player?: Accessor<SpectralPlayer>,
): Accessor<Selection> {
  const snapshot = createPlayerSnapshot(player);
  return createMemo(() => selector(snapshot()), { equals });
}
