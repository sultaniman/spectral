/** Mount controlled public Solid annotation components with application-owned state only. */
import { createSignal, Show } from 'solid-js';
import { render } from '@solidjs/web';
import {
  AnnotationEditor,
  AnnotationPanel,
  type AnnotationDraft,
} from '@spectrals/solid';
import '@spectrals/solid/styles.css';
import {
  annotationFromDraft,
  createAnnotationDraft,
  type Annotation,
} from '../../../../packages/annotations/src/index.js';
import {
  bounds,
  imported,
  newDraft,
  seed,
  selectionDraft,
  source,
} from '../../../../tests/browser/fixtures/standalone-annotation-data.js';

function App() {
  const [annotations, setAnnotations] = createSignal<readonly Annotation[]>([seed]);
  const [active, setActive] = createSignal<string>();
  const [editing, setEditing] = createSignal<string>();
  const [draft, setDraft] = createSignal<AnnotationDraft>();
  const [fileActions, setFileActions] = createSignal(true);
  const [playbackActions, setPlaybackActions] = createSignal(false);
  const [playbackAvailable, setPlaybackAvailable] = createSignal(true);
  const [playing, setPlaying] = createSignal<string>();
  const [action, setAction] = createSignal('');
  const previous = () => annotations().find(({ id }) => id === editing());

  function save(draft: AnnotationDraft) {
    const prior = previous();
    const annotation = annotationFromDraft(draft, source, prior, bounds);
    setAnnotations(
      prior
        ? annotations().map((item) => (item.id === prior.id ? annotation : item))
        : [...annotations(), annotation],
    );
    setActive(annotation.id);
    setDraft(undefined);
    setAction('save');
  }

  return (
    <main style={{ width: '420px' }}>
      <label>
        <input
          type="checkbox"
          checked={fileActions()}
          onChange={(event) => setFileActions(event.currentTarget.checked)}
        />
        External file actions
      </label>
      <label>
        <input
          type="checkbox"
          checked={playbackActions()}
          onChange={(event) => setPlaybackActions(event.currentTarget.checked)}
        />
        External playback actions
      </label>
      <label>
        <input
          type="checkbox"
          checked={playbackAvailable()}
          onChange={(event) => setPlaybackAvailable(event.currentTarget.checked)}
        />
        Playback available
      </label>
      <AnnotationPanel
        class="external-panel"
        aria-label="External annotations"
        style={{ '--spectral-foreground': '#123456' }}
        annotations={annotations()}
        activeAnnotationId={active()}
        onSelect={setActive}
        onEdit={(id) => {
          setEditing(id);
          setDraft(createAnnotationDraft(annotations().find((item) => item.id === id)));
        }}
        onAdd={() => {
          setEditing(undefined);
          setDraft(newDraft());
        }}
        onImport={
          fileActions()
            ? () => {
                setAnnotations([...annotations(), imported]);
                setAction('import');
              }
            : undefined
        }
        onExport={
          fileActions() ? () => setAction('export:' + annotations().length) : undefined
        }
        playingAnnotationId={playing()}
        playbackDisabled={!playbackAvailable()}
        onPlay={
          playbackActions()
            ? (id) => {
                setPlaying(id);
                setAction('play:' + id);
              }
            : undefined
        }
        onStop={
          playbackActions()
            ? (id) => {
                setPlaying(undefined);
                setAction('stop:' + id);
              }
            : undefined
        }
        onJump={
          playbackActions()
            ? (id) => {
                setPlaying(undefined);
                setAction('jump:' + id);
              }
            : undefined
        }
      />
      <Show when={draft()}>
        {(form) => (
          <AnnotationEditor
            class="external-editor"
            aria-label="External editor"
            style={{ '--spectral-surface': '#EDF2F7' }}
            draft={form()}
            bounds={bounds}
            onChange={setDraft}
            onSave={save}
            onCancel={() => {
              setDraft(undefined);
              setAction('cancel');
            }}
            onDelete={
              previous()
                ? () => {
                    setAnnotations(annotations().filter((item) => item.id !== editing()));
                    setDraft(undefined);
                    setActive(undefined);
                    setAction('delete');
                  }
                : undefined
            }
            onReveal={() => setAction('reveal:' + (editing() ?? 'draft'))}
            onUseSelection={() => setDraft(selectionDraft(form()))}
          />
        )}
      </Show>
      <output data-testid="host-action">{action()}</output>
      <output data-testid="host-annotations">{JSON.stringify(annotations())}</output>
    </main>
  );
}

render(() => <App />, document.getElementById('root')!);
