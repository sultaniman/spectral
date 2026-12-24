/** Provide a React Strict Mode fixture for testing mounted viewer option updates. */

import { createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { WaveformViewer } from '../../../packages/react/src/bindings.js';
import { state } from '@spectrals/viewer';

/** Exercise viewer mounting, option forwarding, controller replacement, and Strict Mode cleanup. */
export async function run() {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const controller = {} as never;
  const render = (channelIndex: number, onRender: () => void) =>
    flushSync(() =>
      root.render(
        createElement(
          StrictMode,
          null,
          createElement(WaveformViewer, {
            controller,
            viewId: 'stable',
            display: { channelIndex },
            onRender,
          }),
        ),
      ),
    );
  render(0, () => {});
  const mounts = state.mounts;
  const node = host.querySelector('[data-fixture]');
  const callback = () => {};
  render(1, callback);
  const result = {
    mounts,
    after: state.mounts,
    sameNode: node === host.querySelector('[data-fixture]'),
    channel: state.options.display.channelIndex,
    callback: state.options.onRender === callback,
  };
  flushSync(() => root.unmount());
  return { ...result, cleaned: state.unmounts === state.mounts };
}
