import { createRoot, createSignal } from 'solid-js';
import { createPlayerSelector, createSpectralSelector } from '../../../packages/solid/src/index';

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
      (snapshot) => ({ value: (snapshot as unknown as { value: number }).value * factor() }),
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
  const initial = harness.selected();
  const initialPlayer = harness.player();
  first.update({ other: 1 });
  transport.update({ other: 1 });
  const unchanged = harness.selected() === initial && harness.player() === initialPlayer;
  first.update({ value: 3 });
  transport.update({ value: 3 });
  const changed = harness.selected().value === 3 && harness.player().value === 3;
  const beforeReplacement = harness.selected();
  harness.setCurrent(equalSource);
  const retained = harness.selected() === beforeReplacement && first.count() === 0 && equalSource.count() === 1;
  harness.setCurrent(second);
  const switched = harness.selected().value === 2 && equalSource.count() === 0 && second.count() === 1;
  harness.setFactor(2);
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
