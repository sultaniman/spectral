/** Provide a Solid owner-bound fixture for testing mounted viewer option updates. */

import { createSignal, flush } from 'solid-js';
import { render } from '@solidjs/web';
import { WaveformViewer } from '../../../packages/solid/src/bindings.js';
import { state } from '@spectrals/viewer';

/** Exercise viewer mounting, reactive option forwarding, controller replacement, and owner cleanup. */
export async function run() {
  const host = document.createElement('div');
  document.body.append(host);
  const [channel, setChannel] = createSignal(0);
  const initial = () => {};
  const callback = () => {};
  const [observer, setObserver] = createSignal(() => initial);
  const controller = {} as never;
  const dispose = render(
    () => (
      <WaveformViewer
        controller={controller}
        viewId="stable"
        display={{ channelIndex: channel() }}
        onRender={observer()}
      />
    ),
    host,
  );
  flush();
  const mounts = state.mounts;
  const node = host.querySelector('[data-fixture]');
  setChannel(1);
  setObserver(() => callback);
  flush();
  const result = {
    mounts,
    after: state.mounts,
    sameNode: node === host.querySelector('[data-fixture]'),
    channel: state.options.display.channelIndex,
    callback: state.options.onRender === callback,
  };
  dispose();
  return { ...result, cleaned: state.unmounts === state.mounts };
}
