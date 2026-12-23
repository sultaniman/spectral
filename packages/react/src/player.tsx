/** Borrowed player context and native transport subscriptions. */
import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import type { PlayerSnapshot, SpectralPlayer } from '@spectral/player';
import { useExternalSelector } from './selector.js';

const PlayerContext = createContext<SpectralPlayer | undefined>(undefined);

/** A borrowed transport can be composed alongside SpectralProvider. */
export function PlayerProvider({
  player,
  children,
}: {
  player: SpectralPlayer;
  children: ReactNode;
}) {
  return <PlayerContext.Provider value={player}>{children}</PlayerContext.Provider>;
}

/** Resolve an explicitly supplied player or the nearest provider. */
export function usePlayer(player?: SpectralPlayer): SpectralPlayer {
  const context = useContext(PlayerContext);
  const resolved = player ?? context;
  if (!resolved) throw new Error('A SpectralPlayer or PlayerProvider is required');
  return resolved;
}

/** Subscribe to the complete player snapshot. */
export function usePlayerSnapshot(player?: SpectralPlayer): PlayerSnapshot {
  const resolved = usePlayer(player);
  return useSyncExternalStore(
    resolved.subscribe,
    resolved.getSnapshot,
    resolved.getSnapshot,
  );
}

/** Subscribe to one player value; equal selections retain their previous identity. */
export function usePlayerSelector<Selection>(
  selector: (snapshot: PlayerSnapshot) => Selection,
  equals: (previous: Selection, next: Selection) => boolean = Object.is,
  player?: SpectralPlayer,
): Selection {
  const resolved = usePlayer(player);
  return useExternalSelector(resolved.subscribe, resolved.getSnapshot, selector, equals);
}
