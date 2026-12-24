/** Framework subscriptions and actions for borrowed analysis, waveform, and player resources. */
import { useMemo, useSyncExternalStore } from 'react';
import {
  createAnalysisActions,
  equalAnalysisResource,
  selectAnalysisResource,
  type AnalysisResourceOptions,
  type SpectralController,
} from '@spectrals/controller';
import type { SpectralPlayer } from '@spectrals/player';
import type { WaveformResource } from '@spectrals/viewer';
import { useSpectralController, useSpectralSelector } from './bindings.js';
import { usePlayer, usePlayerSnapshot } from './player.js';

/** Read controller-owned analysis and explicitly start, retry, or cancel it. */
export function useSpectralAnalysis(
  options?: AnalysisResourceOptions,
  controller?: SpectralController,
) {
  const current = useSpectralController(controller);
  const snapshot = useSpectralSelector(
    selectAnalysisResource,
    equalAnalysisResource,
    current,
  );
  const actions = useMemo(
    () => createAnalysisActions(current, options),
    [current, options],
  );
  return useMemo(() => ({ ...snapshot, ...actions }), [snapshot, actions]);
}

/** Subscribe to a borrowed waveform resource. The caller retains its lifecycle. */
export function useWaveform(resource: WaveformResource) {
  const snapshot = useSyncExternalStore(
    resource.subscribe,
    resource.getSnapshot,
    resource.getSnapshot,
  );
  const actions = useMemo(
    () => ({
      update: () => resource.update(),
      retry: () => resource.retry(),
      cancel: () => resource.cancel(),
    }),
    [resource],
  );
  return useMemo(
    () => ({
      ...snapshot,
      data: snapshot.envelope,
      isLoading: snapshot.pending && !snapshot.envelope,
      isProcessing: snapshot.pending,
      isRefining: snapshot.pending && !!snapshot.envelope,
      isError: snapshot.status === 'error',
      isCancelled: snapshot.status === 'cancelled',
      ...actions,
    }),
    [snapshot, actions],
  );
}

/** Read and operate a borrowed player through the same provider as the existing hooks. */
export function usePlayerState(player?: SpectralPlayer) {
  const current = usePlayer(player);
  const snapshot = usePlayerSnapshot(current);
  return useMemo(() => ({ snapshot, actions: current }), [snapshot, current]);
}
