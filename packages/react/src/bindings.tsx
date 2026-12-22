import { createContext, useCallback, useContext, useEffect, useRef, useSyncExternalStore } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { ControllerSnapshot, SpectralController } from '@spectral/controller';
import { mountSpectrogram, mountWaveform } from '@spectral/viewer';
import type { WaveformViewerOptions } from '@spectral/viewer';

const ControllerContext = createContext<SpectralController | undefined>(undefined);

export function SpectralProvider({ controller, children }: { controller: SpectralController; children: ReactNode }) {
  return <ControllerContext.Provider value={controller}>{children}</ControllerContext.Provider>;
}

export function useSpectralController(controller?: SpectralController): SpectralController {
  const context = useContext(ControllerContext);
  const resolved = controller ?? context;
  if (!resolved) throw new Error('A SpectralController or SpectralProvider is required');
  return resolved;
}

export function useSpectralSnapshot(controller?: SpectralController): ControllerSnapshot {
  const resolved = useSpectralController(controller);
  const subscribe = useCallback(
    (listener: () => void) => {
      if (resolved.getSnapshot().disposed) return () => {};
      return resolved.subscribe(listener);
    },
    [resolved],
  );
  const getSnapshot = useCallback(() => resolved.getSnapshot(), [resolved]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export interface ViewerProps {
  controller?: SpectralController;
  viewId?: string;
  className?: string;
  style?: CSSProperties;
  'aria-label'?: string;
  selectionMode?: 'time' | 'time-frequency';
  onError?: (error: unknown) => void;
  onRender?: WaveformViewerOptions['onRender'];
  envelope?: WaveformViewerOptions['envelope'];
  loadEnvelope?: WaveformViewerOptions['loadEnvelope'];
}

function Viewer({
  kind,
  controller,
  viewId,
  className,
  style,
  'aria-label': label,
  selectionMode,
  onError,
  onRender,
  envelope,
  loadEnvelope,
}: ViewerProps & { kind: 'spectrogram' | 'waveform' }) {
  const resolved = useSpectralController(controller);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!host.current) return;
    if (kind === 'spectrogram')
      return mountSpectrogram(host.current, resolved, { viewId, selectionMode, onError, onRender });
    return mountWaveform(host.current, resolved, {
      viewId,
      selectionMode: selectionMode === 'time' ? 'time' : undefined,
      onError,
      onRender,
      envelope,
      loadEnvelope,
    });
  }, [kind, resolved, viewId, selectionMode, onError, onRender, envelope, loadEnvelope]);
  return <div ref={host} className={className} style={style} aria-label={label} />;
}

export function SpectrogramViewer(props: ViewerProps) {
  return <Viewer {...props} kind="spectrogram" />;
}
export function WaveformViewer(props: ViewerProps) {
  return <Viewer {...props} kind="waveform" />;
}
