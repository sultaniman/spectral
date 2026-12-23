/** Borrowed player context and native transport subscriptions. */
import {
  createContext,
  createMemo,
  createRenderEffect,
  createSignal,
  onCleanup,
  useContext,
  type Accessor,
  type JSX,
} from 'solid-js';
import type { PlayerSnapshot, SpectralPlayer } from '@spectral/player';

const PlayerContext = createContext<Accessor<SpectralPlayer>>();

/** A borrowed transport can be composed alongside SpectralProvider. */
export function PlayerProvider(props: {
  player: SpectralPlayer;
  children: JSX.Element;
}): JSX.Element {
  return (
    <PlayerContext.Provider value={() => props.player}>
      {props.children}
    </PlayerContext.Provider>
  );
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
  const [snapshot, setSnapshot] = createSignal(current().getSnapshot());
  // Resubscribe when the borrowed player changes and release the old subscription.
  createRenderEffect(() => {
    const instance = current();
    const unsubscribe = instance.subscribe(() => setSnapshot(instance.getSnapshot()));
    setSnapshot(instance.getSnapshot());
    onCleanup(unsubscribe);
  });
  return snapshot;
}

/** Subscribe to one player value; equal selections retain their previous identity. */
export function createPlayerSelector<Selection>(
  selector: (snapshot: PlayerSnapshot) => Selection,
  equals: (previous: Selection, next: Selection) => boolean = Object.is,
  player?: Accessor<SpectralPlayer>,
): Accessor<Selection> {
  const snapshot = createPlayerSnapshot(player);
  return createMemo(() => selector(snapshot()), undefined, { equals });
}
