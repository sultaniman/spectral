import { createContext, createSignal, onCleanup, useContext, type ParentProps } from 'solid-js';
import { useLocation } from '@solidjs/router';
import { StudioHeader } from './StudioHeader.js';
import './player-demo.css';

type HeaderState = Parameters<typeof StudioHeader>[0];

const HeaderContext = createContext<(state: HeaderState) => void>();

export function useStudioHeader(state: HeaderState) {
  const register = useContext(HeaderContext);
  if (!register) throw new Error('Studio layout is missing');
  register(state);
}

export function StudioLayout(props: ParentProps) {
  const location = useLocation();
  const standalone = () => ['/player', '/spectrogram'].includes(location.pathname.replace(/\/$/, ''));
  const [header, setHeader] = createSignal<HeaderState>();
  const register = (state: HeaderState) => {
    setHeader(state);
    onCleanup(() => setHeader((current) => (current === state ? undefined : current)));
  };

  return (
    <HeaderContext.Provider value={register}>
      <main class={`studio${standalone() ? ' player-demo' : ''}`}>
        <StudioHeader
          disabled={!header()}
          fileName={header()?.fileName ?? '—'}
          sampleRate={header()?.sampleRate}
          channelCount={header()?.channelCount ?? 0}
          durationSeconds={header()?.durationSeconds}
          onLoadSample={() => header()?.onLoadSample()}
          onOpenFile={(file) => header()?.onOpenFile(file)}
        />
        {props.children}
      </main>
    </HeaderContext.Provider>
  );
}
