/** Render the shared Solid studio header, source actions, theme, and navigation. */
import { createSignal, For } from 'solid-js';
import { Link } from '@tanstack/solid-router';
import { Button, Select } from '@spectrals/solid';
import shell from '@spectrals/playground-shared/shell.module.css';
import {
  applyWorkspaceTheme,
  formatFrequency,
  workspaceThemeOptions,
  type WorkspaceTheme,
} from '@spectrals/playground-shared/workspace';
import { OpenUrlControl } from './OpenUrlControl.js';

/** Render source metadata and actions registered by the active route. */
export function StudioHeader(props: {
  disabled?: boolean;
  opening?: boolean;
  fileName: string;
  sampleRate?: number;
  channelCount: number;
  durationSeconds?: number;
  onLoadSample: () => void;
  onOpenFile: (file: File) => void | Promise<void>;
  onOpenUrl?: (url: string) => void | Promise<void>;
}) {
  const [theme, setTheme] = createSignal<WorkspaceTheme>(
    workspaceThemeOptions.find(
      ({ value }) => value === document.documentElement.dataset.spectralTheme,
    )?.value ?? 'dark',
  );

  return (
    <>
      <header class={`${shell.studioHeader} studio-header`}>
        <div class={shell.brand}>
          <span class={`${shell.brandMark} brand-mark`} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
          <h1>Spectral</h1>
        </div>
        <div class={shell.recording}>
          <span class={`${shell.recordingIcon} recording-icon`} aria-hidden="true" />
          <div class={shell.recordingText}>
            <strong title={props.fileName}>{props.fileName}</strong>
            <span>
              {props.sampleRate ? formatFrequency(props.sampleRate) : '—'}{' '}
              <span class={shell.separator}>/</span>{' '}
              {props.channelCount === 2
                ? 'Stereo'
                : props.channelCount === 1
                  ? 'Mono'
                  : `${props.channelCount} channels`}{' '}
              <span class={shell.separator}>/</span>{' '}
              {props.durationSeconds?.toFixed(2) ?? '—'} s
            </span>
          </div>
        </div>
        <div class={shell.fileActions}>
          <label class={shell.themePicker}>
            <span class={shell.themeLabel}>Theme</span>
            <Select
              value={theme()}
              onChange={(event) => {
                const next = event.currentTarget.value as WorkspaceTheme;
                setTheme(next);
                applyWorkspaceTheme(next);
              }}
            >
              <For each={workspaceThemeOptions}>
                {({ value, label }) => <option value={value}>{label}</option>}
              </For>
            </Select>
          </label>
          <Button disabled={props.disabled} onClick={props.onLoadSample}>
            Load sample
          </Button>
          <label
            class={`${shell.filePicker} file-picker primary`}
            data-disabled={props.disabled ? '' : undefined}
            data-spectral-component="button"
            data-spectral-part="root"
            data-spectral-variant="primary"
          >
            <span class="icon icon-folder" aria-hidden="true" />
            Open audio
            <input
              disabled={props.disabled}
              type="file"
              accept="audio/*"
              aria-label="Open audio"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) void props.onOpenFile(file);
                event.currentTarget.value = '';
              }}
            />
          </label>
          <OpenUrlControl opening={props.opening} onOpen={props.onOpenUrl} />
        </div>
      </header>
      <nav class={`${shell.playgroundNav} playground-nav`} aria-label="Playground pages">
        <Link
          to="/"
          activeOptions={{ exact: true }}
          activeProps={{ 'aria-current': 'page' }}
        >
          Analysis
        </Link>
        <Link to="/player" activeProps={{ 'aria-current': 'page' }}>
          Player &amp; waveform
        </Link>
        <Link to="/spectrogram" activeProps={{ 'aria-current': 'page' }}>
          Player &amp; spectrogram
        </Link>
        <Link to="/annotations" activeProps={{ 'aria-current': 'page' }}>
          Annotations
        </Link>
      </nav>
    </>
  );
}
