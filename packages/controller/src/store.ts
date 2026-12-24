/** Publishes immutable controller snapshots to subscribers. */

import type { ControllerSnapshot } from './types.js';

/** Cache snapshots to support external store subscriptions. @see https://react.dev/reference/react/useSyncExternalStore */
export function createSnapshotStore(
  initial: ControllerSnapshot,
  onSubscriberError?: (error: unknown) => void,
) {
  let snapshot = Object.freeze(initial);
  const listeners = new Set<{ listener: () => void }>();
  let notifying = false;
  let pending = false;
  let closing = false;

  const report = (error: unknown): void => {
    try {
      if (onSubscriberError) onSubscriberError(error);
      else if (typeof globalThis.reportError === 'function')
        globalThis.reportError(error);
      else console.error(error);
    } catch {
      // Error reporting must not prevent other subscribers from running.
    }
  };

  const clear = (): void => {
    listeners.clear();
    pending = false;
  };

  const publish = (next: ControllerSnapshot): void => {
    if (snapshot === next) {
      return;
    }

    snapshot = Object.freeze(next);
    // Queue another pass if a listener publishes while this pass is running.
    pending = true;
    if (notifying) {
      return;
    }

    notifying = true;
    try {
      while (pending) {
        pending = false;
        // Fix this pass's membership before calling reentrant subscribers.
        for (const entry of Array.from(listeners)) {
          if (!listeners.has(entry)) continue;
          try {
            entry.listener();
          } catch (error) {
            report(error);
          }
        }
      }
    } finally {
      notifying = false;
      if (closing) clear();
    }
  };

  return {
    getSnapshot: (): ControllerSnapshot => snapshot,
    subscribe: (listener: () => void): (() => void) => {
      const entry = { listener };
      listeners.add(entry);
      return () => {
        listeners.delete(entry);
      };
    },
    publish,
    clear,
    close: (next: ControllerSnapshot): void => {
      closing = true;
      publish(next);
      if (!notifying) clear();
    },
  };
}
