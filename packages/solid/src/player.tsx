import {
  createContext,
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
export function PlayerProvider(props: { player: SpectralPlayer; children: JSX.Element }): JSX.Element {
  return <PlayerContext.Provider value={() => props.player}>{props.children}</PlayerContext.Provider>;
}

export function usePlayer(player?: Accessor<SpectralPlayer>): Accessor<SpectralPlayer> {
  const context = useContext(PlayerContext);
  if (!player && !context) throw new Error('A SpectralPlayer or PlayerProvider is required');
  return player ?? context!;
}

export function createPlayerSnapshot(player?: Accessor<SpectralPlayer>): Accessor<PlayerSnapshot> {
  const current = usePlayer(player);
  const [snapshot, setSnapshot] = createSignal(current().getSnapshot());
  createRenderEffect(() => {
    const instance = current();
    const unsubscribe = instance.subscribe(() => setSnapshot(instance.getSnapshot()));
    setSnapshot(instance.getSnapshot());
    onCleanup(unsubscribe);
  });
  return snapshot;
}
