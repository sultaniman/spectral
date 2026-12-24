/** Keep the studio header and theme mounted while recording sessions change with the route. */
import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { Outlet, useRouterState } from '@tanstack/react-router';
import shell from '@spectrals/playground-shared/shell.module.css';
import { StudioHeader, type StudioRecording } from './StudioHeader.js';

const RecordingContext = createContext<
  Dispatch<SetStateAction<StudioRecording | undefined>> | undefined
>(undefined);

/** Attach the current page's file actions and release them when it leaves. */
export function useStudioRecording(recording: StudioRecording) {
  const setRecording = useContext(RecordingContext);
  if (!setRecording) throw new Error('Studio layout is missing');

  useLayoutEffect(() => {
    setRecording(recording);
    return () => setRecording((current) => (current === recording ? undefined : current));
  }, [recording, setRecording]);
}

/** Render the shared header and the active route. */
export function StudioLayout() {
  const [recording, setRecording] = useState<StudioRecording>();
  const standalone = useRouterState({
    select: ({ location }) =>
      ['/player', '/spectrogram'].includes(location.pathname.replace(/\/$/, '')),
  });

  return (
    <main
      className={`${shell.studio} studio${standalone ? ` ${shell.standalone} player-demo` : ''}`}
    >
      <StudioHeader recording={recording} />
      <RecordingContext value={setRecording}>
        <Outlet />
      </RecordingContext>
    </main>
  );
}
