import type { JSX } from '@solidjs/web';
import { createEffect, createSignal } from 'solid-js';
import type { SpectralController } from '@spectrals/controller';
import {
  mountPlotNavigation,
  type MountedPlotNavigation,
  type PlotNavigationOptions,
} from '@spectrals/viewer';
import { useSpectralController } from './bindings.js';

export interface PlotNavigationProps extends PlotNavigationOptions {
  controller?: SpectralController;
  class?: string;
  style?: JSX.CSSProperties;
}

/** Place navigation anywhere, using a supplied controller or the nearest provider. */
export function PlotNavigation(props: PlotNavigationProps): JSX.Element {
  const controller = useSpectralController(() => props.controller);
  const [host, setHost] = createSignal<HTMLDivElement>();
  const [mounted, setMounted] = createSignal<MountedPlotNavigation>();

  createEffect(
    () => {
      const element = host();
      if (!element) return;
      return { element, instance: controller() };
    },
    (identity) => {
      if (!identity) return;

      const navigation = mountPlotNavigation(identity.element, identity.instance);
      setMounted(navigation);
      return () => {
        setMounted(undefined);
        navigation.dispose();
      };
    },
  );

  createEffect(
    () => ({
      navigation: mounted(),
      options: {
        frequency: props.frequency,
        panMode: props.panMode,
        onPanModeChange: props.onPanModeChange,
      },
    }),
    ({ navigation, options }) => navigation?.setOptions(options),
  );

  return <div ref={setHost} class={props.class} style={props.style} />;
}
