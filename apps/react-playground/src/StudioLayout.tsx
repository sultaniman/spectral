/** Keep the studio header and theme mounted while recording sessions change with the route. */
import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { Link, Outlet, useRouterState } from '@tanstack/react-router';
import { Button, Select } from '@spectrals/react';
import type { SpectralController } from '@spectrals/controller';
import type { SourceSession } from '@spectrals/playground-shared/source-session';
import {
  applyWorkspaceTheme,
  formatFrequency,
  sourceChannelCount,
  workspaceThemeOptions,
  type WorkspaceTheme,
} from '@spectrals/playground-shared/workspace';
import shell from '@spectrals/playground-shared/shell.module.css';
import { OpenUrlControl } from './OpenUrlControl.js';

export interface StudioRecording {
  controller: SpectralController;
  sourceSession: SourceSession;
  loadSample(): void;
  openFile(file: File): Promise<void>;
  openUrl(url: string): Promise<void>;
}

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

const idleRecording = { fileName: '—', isOpening: false, error: '' };
const getIdleRecording = () => idleRecording;
const noSubscription = () => () => {};

function StudioHeader({ recording }: { recording?: StudioRecording }) {
  const [theme, setTheme] = useState<WorkspaceTheme>(() =>
    document.documentElement.dataset.spectralTheme === 'light' ? 'light' : 'dark',
  );
  const session = recording?.sourceSession;
  const controller = recording?.controller;
  const { fileName, isOpening } = useSyncExternalStore(
    session?.subscribe ?? noSubscription,
    session?.getSnapshot ?? getIdleRecording,
  );
  const source = useSyncExternalStore(
    controller?.subscribe ?? noSubscription,
    () => controller?.getSnapshot().source,
  );
  const duration = controller?.getSnapshot().sourceDurationSeconds;
  const channels = sourceChannelCount({ source });

  return (
    <>
      <header className={`${shell.studioHeader} studio-header`}>
        <div className={shell.brand}>
          <span className={`${shell.brandMark} brand-mark`} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
          <h1>Spectral</h1>
        </div>
        <div className={shell.recording}>
          <span className={`${shell.recordingIcon} recording-icon`} aria-hidden="true" />
          <div className={shell.recordingText}>
            <strong title={fileName}>{fileName}</strong>
            <span>
              {source ? formatFrequency(source.sampleRate) : '—'}{' '}
              <span className={shell.separator}>/</span>{' '}
              {channels === 2
                ? 'Stereo'
                : channels === 1
                  ? 'Mono'
                  : `${channels} channels`}{' '}
              <span className={shell.separator}>/</span> {duration?.toFixed(2) ?? '—'} s
            </span>
          </div>
        </div>
        <div className={shell.fileActions}>
          <label className={shell.themePicker}>
            <span className={shell.themeLabel}>Theme</span>
            <Select
              value={theme}
              onChange={(event) => {
                const next = event.currentTarget.value as WorkspaceTheme;
                setTheme(next);
                applyWorkspaceTheme(next);
              }}
            >
              {workspaceThemeOptions.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </label>
          <Button disabled={!recording} onClick={recording?.loadSample}>
            Load sample
          </Button>
          <label
            className={`${shell.filePicker} file-picker primary`}
            data-disabled={!recording ? '' : undefined}
            data-spectral-component="button"
            data-spectral-part="root"
            data-spectral-variant="primary"
          >
            <span className="icon icon-folder" aria-hidden="true" />
            Open audio
            <input
              disabled={!recording}
              type="file"
              accept="audio/*"
              aria-label="Open audio"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void recording?.openFile(file);
              }}
            />
          </label>
          <OpenUrlControl opening={isOpening} onOpen={recording?.openUrl} />
        </div>
      </header>
      <nav
        className={`${shell.playgroundNav} playground-nav`}
        aria-label="Playground pages"
      >
        <Link to="/" activeOptions={{ exact: true }}>
          Analysis
        </Link>
        <Link to="/player">Player &amp; waveform</Link>
        <Link to="/spectrogram">Player &amp; spectrogram</Link>
        <Link to="/annotations">Annotations</Link>
      </nav>
    </>
  );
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
