/** Framework subscriptions and actions for borrowed analysis, waveform, and player resources. */
import { createEffect, createMemo, createSignal, type Accessor } from 'solid-js';
import {
  createAnalysisActions,
  equalAnalysisResource,
  selectAnalysisResource,
  type AnalysisResourceOptions,
  type SpectralController,
} from '@spectrals/controller';
import type { SpectralPlayer } from '@spectrals/player';
import type { WaveformResource } from '@spectrals/viewer';
import { createSpectralSelector, useSpectralController } from './bindings.js';
import { createPlayerSnapshot, usePlayer } from './player.js';

/** Read controller-owned analysis and explicitly start, retry, or cancel it. */
export function createSpectralAnalysis(
  options?: AnalysisResourceOptions,
  controller?: Accessor<SpectralController>,
) {
  const current = useSpectralController(controller);
  const snapshot = createSpectralSelector(
    selectAnalysisResource,
    equalAnalysisResource,
    current,
  );
  return {
    snapshot,
    run: () => createAnalysisActions(current(), options).run(),
    retry: () => createAnalysisActions(current(), options).retry(),
    cancel: () => current().cancel(),
  };
}

/** Subscribe to a borrowed waveform resource; ownership remains with the caller. */
export function createWaveform(resource: Accessor<WaveformResource>) {
  const [revision, setRevision] = createSignal(0);
  const snapshot = createMemo(() => {
    revision();
    return resource().getSnapshot();
  });

  // Follow resource replacement without taking ownership of either resource.
  createEffect(
    () => resource(),
    (current) => {
      const unsubscribe = current.subscribe(() => setRevision((value) => value + 1));
      setRevision((value) => value + 1);
      return unsubscribe;
    },
  );
  const state = createMemo(() => {
    const value = snapshot();
    return {
      ...value,
      data: value.envelope,
      isLoading: value.pending && !value.envelope,
      isProcessing: value.pending,
      isRefining: value.pending && !!value.envelope,
      isError: value.status === 'error',
      isCancelled: value.status === 'cancelled',
    };
  });
  return {
    snapshot: state,
    update: () => resource().update(),
    retry: () => resource().retry(),
    cancel: () => resource().cancel(),
  };
}

/** Read and operate a borrowed player through the same provider as the existing accessors. */
export function createPlayerState(player?: Accessor<SpectralPlayer>) {
  const current = usePlayer(player);
  return { snapshot: createPlayerSnapshot(current), actions: current };
}
