import { createSignal, onSettled } from 'solid-js';
import type { SourceSession } from '@spectrals/playground-shared/source-session';

/** Observe a route-owned source session for the lifetime of the consuming component. */
export function createSourceSnapshot(session: SourceSession) {
  const [snapshot, setSnapshot] = createSignal(session.getSnapshot());

  onSettled(() => {
    const refresh = () => setSnapshot(session.getSnapshot());
    const unsubscribe = session.subscribe(refresh);
    refresh();
    return unsubscribe;
  });

  return snapshot;
}
