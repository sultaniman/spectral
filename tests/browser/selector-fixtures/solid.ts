/** Provide Solid fixtures for selector identity, resource queries, owner replacement, and cleanup. */

import { createRoot, createSignal, flush } from 'solid-js';
import {
  createPlayerSelector,
  createSpectralSelector,
} from '../../../packages/solid/src/index';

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

/** Exercise Solid selector equality, reactive provider replacement, and owner cleanup. */
export function run() {
  const first = store(1);
  const second = store(2);
  const equalSource = store(3);
  const transport = store(1);
  const equals = (a: { value: number }, b: { value: number }) => a.value === b.value;

  const harness = createRoot((dispose) => {
    const [current, setCurrent] = createSignal(first);
    const [factor, setFactor] = createSignal(1);
    const selected = createSpectralSelector(
      (snapshot) => ({
        value: (snapshot as unknown as { value: number }).value * factor(),
      }),
      equals,
      () => current() as never,
    );
    const player = createPlayerSelector(
      (snapshot) => ({ value: (snapshot as unknown as { value: number }).value }),
      equals,
      () => transport as never,
    );
    return { dispose, selected, player, setCurrent, setFactor };
  });
  flush();
  const initial = harness.selected();
  const initialPlayer = harness.player();
  first.update({ other: 1 });
  transport.update({ other: 1 });
  flush();
  const unchanged = harness.selected() === initial && harness.player() === initialPlayer;
  first.update({ value: 3 });
  transport.update({ value: 3 });
  flush();
  const changed = harness.selected().value === 3 && harness.player().value === 3;
  const beforeReplacement = harness.selected();
  harness.setCurrent(equalSource);
  flush();
  const retained =
    harness.selected() === beforeReplacement &&
    first.count() === 0 &&
    equalSource.count() === 1;
  harness.setCurrent(second);
  flush();
  const switched =
    harness.selected().value === 2 && equalSource.count() === 0 && second.count() === 1;
  harness.setFactor(2);
  flush();
  const selectorChanged = harness.selected().value === 4;
  harness.dispose();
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
  const { createSpectralAnalysis, createWaveform } =
    await import('../../../packages/solid/src/index');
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
  const harness = createRoot((dispose) => {
    const [current, setCurrent] = createSignal(first);
    const analysis = createSpectralAnalysis(undefined, () => current() as never);
    const selected = createWaveform(() => wave);
    return { dispose, setCurrent, analysis, selected };
  });
  flush();
  const previous = harness.analysis.snapshot();
  first.change();
  flush();
  const stable = harness.analysis.snapshot() === previous;
  harness.selected.cancel();
  flush();
  const waveformCancelled = harness.selected.snapshot().isCancelled;
  harness.setCurrent(second);
  flush();
  harness.analysis.cancel();
  const switched =
    first.count() === 0 && second.count() === 1 && second.cancelled() === 1;
  harness.dispose();
  return {
    stable,
    waveformCancelled,
    switched,
    cleaned: second.count() === 0 && wave.count() === 0 && !wave.disposed(),
  };
}
