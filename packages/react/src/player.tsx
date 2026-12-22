import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import type { PlayerSnapshot, SpectralPlayer } from '@spectral/player';

const PlayerContext = createContext<SpectralPlayer | undefined>(undefined);

/** A borrowed transport can be composed alongside SpectralProvider. */
export function PlayerProvider({ player, children }: { player: SpectralPlayer; children: ReactNode }) {
  return <PlayerContext.Provider value={player}>{children}</PlayerContext.Provider>;
}

export function usePlayer(player?: SpectralPlayer): SpectralPlayer {
  const context = useContext(PlayerContext);
  const resolved = player ?? context;
  if (!resolved) throw new Error('A SpectralPlayer or PlayerProvider is required');
  return resolved;
}

export function usePlayerSnapshot(player?: SpectralPlayer): PlayerSnapshot {
  const resolved = usePlayer(player);
  return useSyncExternalStore(resolved.subscribe, resolved.getSnapshot, resolved.getSnapshot);
}
