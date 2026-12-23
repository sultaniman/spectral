/** React external-store selection with stable identities for equal values. */
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';

/** Select from a cached external snapshot without publishing equal values to React. */
export function useExternalSelector<Snapshot, Selection>(
  subscribe: (listener: () => void) => () => void,
  getSnapshot: () => Snapshot,
  selector: (snapshot: Snapshot) => Selection,
  equals: (previous: Selection, next: Selection) => boolean,
): Selection {
  const committed = useRef<{ value: Selection } | undefined>(undefined);
  // Preserve a committed selection across selector changes when equality still holds.
  const getSelection = useMemo(() => {
    let hasSnapshot = false;
    let previousSnapshot: Snapshot;
    let previousSelection: Selection;

    return () => {
      const snapshot = getSnapshot();
      if (hasSnapshot && Object.is(previousSnapshot, snapshot)) return previousSelection;

      const next = selector(snapshot);
      if (hasSnapshot && equals(previousSelection, next)) {
        previousSnapshot = snapshot;
        return previousSelection;
      }

      if (!hasSnapshot && committed.current && equals(committed.current.value, next)) {
        previousSelection = committed.current.value;
      } else {
        previousSelection = next;
      }

      hasSnapshot = true;
      previousSnapshot = snapshot;
      return previousSelection;
    };
  }, [getSnapshot, selector, equals]);
  const selected = useSyncExternalStore(subscribe, getSelection, getSelection);

  useEffect(() => {
    committed.current = { value: selected };
  }, [selected]);

  return selected;
}
