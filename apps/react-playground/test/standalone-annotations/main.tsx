/** Mount controlled public React annotation components with application-owned state only. */
import { useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AnnotationEditor,
  AnnotationPanel,
  type AnnotationDraft,
} from '@spectrals/react';
import '@spectrals/react/styles.css';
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
  const [annotations, setAnnotations] = useState<readonly Annotation[]>([seed]);
  const [active, setActive] = useState<string>();
  const [editing, setEditing] = useState<string>();
  const [draft, setDraft] = useState<AnnotationDraft>();
  const [fileActions, setFileActions] = useState(true);
  const [playbackActions, setPlaybackActions] = useState(false);
  const [playbackAvailable, setPlaybackAvailable] = useState(true);
  const [playing, setPlaying] = useState<string>();
  const [action, setAction] = useState('');
  const previous = annotations.find(({ id }) => id === editing);

  function save(draft: AnnotationDraft) {
    const annotation = annotationFromDraft(draft, source, previous, bounds);
    setAnnotations(
      previous
        ? annotations.map((item) => (item.id === previous.id ? annotation : item))
        : [...annotations, annotation],
    );
    setActive(annotation.id);
    setDraft(undefined);
    setAction('save');
  }

  return (
    <main style={{ width: 420 }}>
      <label>
        <input
          type="checkbox"
          checked={fileActions}
          onChange={(event) => setFileActions(event.currentTarget.checked)}
        />
        External file actions
      </label>
      <label>
        <input
          type="checkbox"
          checked={playbackActions}
          onChange={(event) => setPlaybackActions(event.currentTarget.checked)}
        />
        External playback actions
      </label>
      <label>
        <input
          type="checkbox"
          checked={playbackAvailable}
          onChange={(event) => setPlaybackAvailable(event.currentTarget.checked)}
        />
        Playback available
      </label>
      <AnnotationPanel
        className="external-panel"
        aria-label="External annotations"
        style={{ '--spectral-foreground': '#123456' } as CSSProperties}
        annotations={annotations}
        activeAnnotationId={active}
        onSelect={setActive}
        onEdit={(id) => {
          setEditing(id);
          setDraft(createAnnotationDraft(annotations.find((item) => item.id === id)));
        }}
        onAdd={() => {
          setEditing(undefined);
          setDraft(newDraft());
        }}
        onImport={
          fileActions
            ? () => {
                setAnnotations([...annotations, imported]);
                setAction('import');
              }
            : undefined
        }
        onExport={
          fileActions ? () => setAction('export:' + annotations.length) : undefined
        }
        playingAnnotationId={playing}
        playbackDisabled={!playbackAvailable}
        onPlay={
          playbackActions
            ? (id) => {
                setPlaying(id);
                setAction('play:' + id);
              }
            : undefined
        }
        onStop={
          playbackActions
            ? (id) => {
                setPlaying(undefined);
                setAction('stop:' + id);
              }
            : undefined
        }
        onJump={
          playbackActions
            ? (id) => {
                setPlaying(undefined);
                setAction('jump:' + id);
              }
            : undefined
        }
      />
      {draft && (
        <AnnotationEditor
          className="external-editor"
          aria-label="External editor"
          style={{ '--spectral-surface': '#EDF2F7' } as CSSProperties}
          draft={draft}
          bounds={bounds}
          onChange={setDraft}
          onSave={save}
          onCancel={() => {
            setDraft(undefined);
            setAction('cancel');
          }}
          onDelete={
            previous
              ? () => {
                  setAnnotations(annotations.filter((item) => item.id !== previous.id));
                  setDraft(undefined);
                  setActive(undefined);
                  setAction('delete');
                }
              : undefined
          }
          onReveal={() => setAction('reveal:' + (editing ?? 'draft'))}
          onUseSelection={() => setDraft(selectionDraft(draft))}
        />
      )}
      <output data-testid="host-action">{action}</output>
      <output data-testid="host-annotations">{JSON.stringify(annotations)}</output>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
