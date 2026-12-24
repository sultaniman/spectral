/** Tests for controller store behavior. */

import { expect, it, vi } from 'vitest';
import { createSnapshotStore } from '../src/store.js';
import type { ControllerSnapshot } from '../src/types.js';

const state = (value: number) => ({ value }) as unknown as ControllerSnapshot;

it('publishes before notifying, suppresses identical snapshots and unsubscribes', () => {
  const initial = state(0);
  const store = createSnapshotStore(initial);
  const next = state(1);
  const listener = vi.fn(() => expect(store.getSnapshot()).toBe(next));
  const unsubscribe = store.subscribe(listener);
  store.publish(initial);
  expect(listener).not.toHaveBeenCalled();
  store.publish(next);
  expect(Object.isFrozen(next)).toBe(true);
  unsubscribe();
  unsubscribe();
  store.publish(state(2));
  expect(listener).toHaveBeenCalledOnce();
});

it('queues reentrant publications, isolates failures, and respects clear', () => {
  const errors: unknown[] = [];
  const store = createSnapshotStore(state(0), (error) => {
    errors.push(error);
    throw error;
  });
  const observed: ControllerSnapshot[] = [];
  const second = state(2);
  store.subscribe(() => {
    observed.push(store.getSnapshot());
    if (observed.length === 1) store.publish(second);
    else store.clear();

    throw new Error('listener');
  });
  const other = vi.fn();
  store.subscribe(other);
  store.publish(state(1));
  expect(observed).toHaveLength(2);
  expect(observed[1]).toBe(second);
  expect(other).toHaveBeenCalledOnce();
  expect(errors).toHaveLength(2);
});
