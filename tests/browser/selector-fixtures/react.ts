/** Provide React fixtures for selector identity, resource queries, owner replacement, and Strict Mode cleanup. */

import { act, createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  PlayerProvider,
  SpectralProvider,
  usePlayerSelector,
  useSpectralSelector,
} from '../../../packages/react/src/index';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/** Create a minimal snapshot store with observable subscriber counts. */
function store(value: number) {
  let snapshot = { value, other: 0, disposed: false };
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    update(patch: Partial<typeof snapshot>) {
      snapshot = { ...snapshot, ...patch };
      listeners.forEach((listener) => listener());
    },
    count: () => listeners.size,
  };
}

/** Exercise selector equality, provider replacement, and Strict Mode cleanup. */
export async function run() {
  const first = store(1);
  const second = store(2);
  const equalSource = store(3);
  const transport = store(1);
  const root = createRoot(document.createElement('div'));
  const controllerSelections: { value: number }[] = [];
  const playerSelections: { value: number }[] = [];
  const equals = (a: { value: number }, b: { value: number }) => a.value === b.value;

  /** Collect controller and player selector values on each render. */
  function Consumer({ factor }: { factor: number }) {
    controllerSelections.push(
      useSpectralSelector(
        (snapshot) => ({
          value: (snapshot as unknown as { value: number }).value * factor,
        }),
        equals,
      ),
    );
    playerSelections.push(
      usePlayerSelector(
        (snapshot) => ({ value: (snapshot as unknown as { value: number }).value }),
        equals,
      ),
    );
    return null;
  }

  /** Render both provider subscriptions using the current controller and selector factor. */
  function render(controller: typeof first, factor = 1) {
    root.render(
      createElement(
        StrictMode,
        null,
        createElement(
          SpectralProvider,
          { controller: controller as never },
          createElement(
            PlayerProvider,
            { player: transport as never },
            createElement(Consumer, { factor }),
          ),
        ),
      ),
    );
  }

  await act(() => render(first));
  const initialController = controllerSelections.at(-1);
  const initialPlayer = playerSelections.at(-1);
  const initialRenders = controllerSelections.length;
  await act(() => {
    first.update({ other: 1 });
    transport.update({ other: 1 });
  });
  const unchanged =
    controllerSelections.length === initialRenders &&
    controllerSelections.at(-1) === initialController &&
    playerSelections.at(-1) === initialPlayer;
  await act(() => {
    first.update({ value: 3 });
    transport.update({ value: 3 });
  });
  const changed =
    controllerSelections.at(-1)?.value === 3 && playerSelections.at(-1)?.value === 3;
  const beforeReplacement = controllerSelections.at(-1);
  await act(() => render(equalSource));
  const retained =
    controllerSelections.at(-1) === beforeReplacement &&
    first.count() === 0 &&
    equalSource.count() === 1;
  await act(() => render(second));
  const switched =
    controllerSelections.at(-1)?.value === 2 &&
    equalSource.count() === 0 &&
    second.count() === 1;
  await act(() => render(second, 2));
  const selectorChanged = controllerSelections.at(-1)?.value === 4;
  await act(() => root.unmount());
  return {
    unchanged,
    changed,
    switched,
    retained,
    selectorChanged,
    cleaned: second.count() === 0 && transport.count() === 0,
  };
}

/** Exercise borrowed analysis and waveform queries through cancellation and owner replacement. */
export async function runResources() {
  const { useSpectralAnalysis, useWaveform } =
    await import('../../../packages/react/src/index');
  /** Create an analysis owner that records subscriptions and cancellation actions. */
  function controller() {
    let snapshot = { analysis: { status: 'idle' as const }, disposed: false };
    const listeners = new Set<() => void>();
    let cancelled = 0;
    return {
      getSnapshot: () => snapshot,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      cancel: () => {
        cancelled++;
      },
      change: () => {
        snapshot = { ...snapshot };
        listeners.forEach((listener) => listener());
      },
      count: () => listeners.size,
      cancelled: () => cancelled,
    };
  }
  /** Create a waveform owner with observable resource cancellation and disposal. */
  function waveform() {
    let snapshot = {
      status: 'idle' as 'idle' | 'cancelled',
      pending: false,
      isPreview: false,
    };
    const listeners = new Set<() => void>();
    let disposed = false;
    return {
      getSnapshot: () => snapshot,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      update() {},
      retry() {},
      cancel() {
        snapshot = { ...snapshot, status: 'cancelled' };
        listeners.forEach((listener) => listener());
      },
      dispose() {
        disposed = true;
      },
      count: () => listeners.size,
      disposed: () => disposed,
    };
  }
  const first = controller();
  const second = controller();
  const wave = waveform();
  const root = createRoot(document.createElement('div'));
  let analysis!: ReturnType<typeof useSpectralAnalysis>;
  let selected!: ReturnType<typeof useWaveform>;
  let renders = 0;
  /** Capture the current resource queries and count actual component renders. */
  function Consumer({ current }: { current: typeof first }) {
    analysis = useSpectralAnalysis(undefined, current as never);
    selected = useWaveform(wave);
    renders++;
    return null;
  }
  const render = (current: typeof first) =>
    root.render(createElement(StrictMode, null, createElement(Consumer, { current })));
  await act(() => render(first));
  const previous = analysis;
  const previousRenders = renders;
  await act(() => first.change());
  const stable = analysis === previous && renders === previousRenders;
  await act(() => selected.cancel());
  const waveformCancelled = selected.isCancelled;
  await act(() => render(second));
  analysis.cancel();
  const switched =
    first.count() === 0 && second.count() === 1 && second.cancelled() === 1;
  await act(() => root.unmount());
  return {
    stable,
    waveformCancelled,
    switched,
    cleaned: second.count() === 0 && wave.count() === 0 && !wave.disposed(),
  };
}
