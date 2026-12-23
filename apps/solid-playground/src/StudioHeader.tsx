import { createSignal, For } from 'solid-js';
import { A } from '@solidjs/router';
import { Button, Select } from '@spectral/solid';
import {
  applyWorkspaceTheme,
  formatFrequency,
  workspaceThemeOptions,
  type WorkspaceTheme,
} from '@spectral/playground-shared/workspace';

export function StudioHeader(props: {
  disabled?: boolean;
  fileName: string;
  sampleRate?: number;
  channelCount: number;
  durationSeconds?: number;
  onLoadSample: () => void;
  onOpenFile: (file: File) => void | Promise<void>;
}) {
  const [theme, setTheme] = createSignal<WorkspaceTheme>(
    workspaceThemeOptions.find(({ value }) => value === document.documentElement.dataset.spectralTheme)?.value ??
      'dark',
  );

  return (
    <>
      <header class="studio-header">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
          <h1>Spectral</h1>
        </div>
        <div class="recording">
          <span class="recording-icon" aria-hidden="true" />
          <div class="recording-text">
            <strong title={props.fileName}>{props.fileName}</strong>
            <span>
              {props.sampleRate ? formatFrequency(props.sampleRate) : '—'} <span class="separator">/</span>{' '}
              {props.channelCount === 2
                ? 'Stereo'
                : props.channelCount === 1
                  ? 'Mono'
                  : `${props.channelCount} channels`}{' '}
              <span class="separator">/</span> {props.durationSeconds?.toFixed(2) ?? '—'} s
            </span>
          </div>
        </div>
        <div class="file-actions">
          <label class="theme-picker">
            Theme
            <Select
              controlSize="sm"
              value={theme()}
              onChange={(event) => {
                const next = event.currentTarget.value as WorkspaceTheme;
                setTheme(next);
                applyWorkspaceTheme(next);
              }}
            >
              <For each={workspaceThemeOptions}>{({ value, label }) => <option value={value}>{label}</option>}</For>
            </Select>
          </label>
          <Button disabled={props.disabled} onClick={props.onLoadSample}>
            Load sample
          </Button>
          <label
            class="file-picker primary"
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
        </div>
      </header>
      <nav class="playground-nav" aria-label="Playground pages">
        <A href="/" end>
          Analysis
        </A>
        <A href="/player" end>
          Player &amp; waveform
        </A>
        <A href="/spectrogram" end>
          Player &amp; spectrogram
        </A>
      </nav>
    </>
  );
}
