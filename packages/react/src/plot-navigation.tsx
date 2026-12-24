import { useEffect, useRef, type CSSProperties } from 'react';
import type { SpectralController } from '@spectrals/controller';
import {
  mountPlotNavigation,
  type MountedPlotNavigation,
  type PlotNavigationOptions,
} from '@spectrals/viewer';
import { useSpectralController } from './bindings.js';

export interface PlotNavigationProps extends PlotNavigationOptions {
  controller?: SpectralController;
  className?: string;
  style?: CSSProperties;
}

/** Place navigation anywhere, using a supplied controller or the nearest provider. */
export function PlotNavigation({
  controller,
  className,
  style,
  frequency,
  panMode,
  onPanModeChange,
}: PlotNavigationProps) {
  const resolved = useSpectralController(controller);
  const host = useRef<HTMLDivElement>(null);
  const mounted = useRef<MountedPlotNavigation>(null);

  useEffect(() => {
    const navigation = mountPlotNavigation(host.current!, resolved);
    mounted.current = navigation;
    return () => navigation.dispose();
  }, [resolved]);

  useEffect(() => {
    mounted.current?.setOptions({ frequency, panMode, onPanModeChange });
  }, [resolved, frequency, panMode, onPanModeChange]);

  return <div ref={host} className={className} style={style} />;
}
