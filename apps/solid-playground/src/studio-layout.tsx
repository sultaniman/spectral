/** Keep the studio shell mounted while route-owned sessions register header actions. */
import { createContext, createSignal, Loading, onSettled, useContext } from 'solid-js';
import { Outlet, useRouterState } from '@tanstack/solid-router';
import shell from '@spectrals/playground-shared/shell.module.css';
import { StudioHeader } from './StudioHeader.js';

type HeaderState = Parameters<typeof StudioHeader>[0];

const HeaderContext = createContext<(state: HeaderState) => () => void>();

/** Register route-owned source metadata and actions with the persistent shell. */
export function useStudioHeader(state: HeaderState) {
  const register = useContext(HeaderContext);
  if (!register) throw new Error('Studio layout is missing');

  onSettled(() => register(state));
}

/** Render the persistent shell and clear route header state on cleanup. */
export function StudioLayout() {
  const standalone = useRouterState({
    select: ({ location }) =>
      ['/player', '/spectrogram'].includes(location.pathname.replace(/\/$/, '')),
  });
  const [header, setHeader] = createSignal<HeaderState>();
  const register = (state: HeaderState) => {
    setHeader(state);
    // A departing route must not erase a newer route's registration.
    return () => setHeader((current) => (current === state ? undefined : current));
  };

  return (
    <HeaderContext value={register}>
      <main
        class={`${shell.studio} studio${standalone() ? ` ${shell.standalone} player-demo` : ''}`}
      >
        <StudioHeader
          disabled={!header()}
          opening={header()?.opening}
          fileName={header()?.fileName ?? '—'}
          sampleRate={header()?.sampleRate}
          channelCount={header()?.channelCount ?? 0}
          durationSeconds={header()?.durationSeconds}
          onLoadSample={() => header()?.onLoadSample()}
          onOpenFile={(file) => header()?.onOpenFile(file)}
          onOpenUrl={header()?.onOpenUrl}
        />
        <Loading>
          <Outlet />
        </Loading>
      </main>
    </HeaderContext>
  );
}
