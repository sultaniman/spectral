import { act, createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  PlayerProvider,
  SpectralProvider,
  usePlayerSelector,
  useSpectralSelector,
} from '../../../packages/react/src/index';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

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

export async function run() {
  const first = store(1);
  const second = store(2);
  const equalSource = store(3);
  const transport = store(1);
  const root = createRoot(document.createElement('div'));
  const controllerSelections: { value: number }[] = [];
  const playerSelections: { value: number }[] = [];
  const equals = (a: { value: number }, b: { value: number }) => a.value === b.value;

  function Consumer({ factor }: { factor: number }) {
    controllerSelections.push(
      useSpectralSelector((snapshot) => ({ value: (snapshot as unknown as { value: number }).value * factor }), equals),
    );
    playerSelections.push(
      usePlayerSelector((snapshot) => ({ value: (snapshot as unknown as { value: number }).value }), equals),
    );
    return null;
  }

  function render(controller: typeof first, factor = 1) {
    root.render(
      createElement(
        StrictMode,
        null,
        createElement(
          SpectralProvider,
          { controller: controller as never },
          createElement(PlayerProvider, { player: transport as never }, createElement(Consumer, { factor })),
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
  const changed = controllerSelections.at(-1)?.value === 3 && playerSelections.at(-1)?.value === 3;
  const beforeReplacement = controllerSelections.at(-1);
  await act(() => render(equalSource));
  const retained =
    controllerSelections.at(-1) === beforeReplacement && first.count() === 0 && equalSource.count() === 1;
  await act(() => render(second));
  const switched = controllerSelections.at(-1)?.value === 2 && equalSource.count() === 0 && second.count() === 1;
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
