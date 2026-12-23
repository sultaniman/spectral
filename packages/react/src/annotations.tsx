/** Standalone controlled annotation list and editor for React applications. */
import {
  forwardRef,
  useState,
  type ComponentPropsWithoutRef,
  type CSSProperties,
} from 'react';
import {
  annotationChannelOptions,
  annotationEditorError,
  annotationNumberField,
  annotationPalette,
  annotationPlaybackAction,
  annotationRegionOptions,
  annotationRow,
  type AnnotationDraft,
  type AnnotationEditorOptions,
  type AnnotationNumberFieldKey,
  type AnnotationPanelOptions,
} from '@spectral/viewer';
import { Button, Select } from './controls.js';

/** Host-controlled annotation actions and native section attributes. */
export type AnnotationPanelProps = AnnotationPanelOptions &
  Omit<ComponentPropsWithoutRef<'section'>, keyof AnnotationPanelOptions>;

/** Present a controlled collection without requiring a controller or plot context. */
export const AnnotationPanel = forwardRef<HTMLElement, AnnotationPanelProps>(
  function AnnotationPanel(
    {
      annotations,
      activeAnnotationId,
      disabled,
      playingAnnotationId,
      playbackDisabled,
      onSelect,
      onAdd,
      onEdit,
      onImport,
      onExport,
      onPlay,
      onStop,
      onJump,
      ...props
    },
    ref,
  ) {
    const selected = annotations.find(({ id }) => id === activeAnnotationId);

    return (
      <section
        {...props}
        ref={ref}
        aria-label={props['aria-label'] ?? 'Annotations'}
        data-spectral-component="annotation-panel"
        data-spectral-part="root"
      >
        <header data-spectral-part="heading">
          <h2>Annotations ({annotations.length})</h2>
        </header>
        <div data-spectral-part="actions">
          <Button variant="primary" disabled={disabled} onClick={onAdd}>
            Add
          </Button>
          {onImport && (
            <Button disabled={disabled} onClick={onImport}>
              Import
            </Button>
          )}
          {onExport && (
            <Button disabled={!annotations.length} onClick={onExport}>
              Export
            </Button>
          )}
        </div>
        {annotations.length ? (
          <ul
            data-spectral-part="list"
            data-spectral-playback={onPlay || onStop || onJump ? '' : undefined}
          >
            {annotations.map((annotation) => {
              const { label, detail, color } = annotationRow(annotation);
              const action = annotationPlaybackAction(annotation, label, {
                playingAnnotationId,
                onPlay,
                onStop,
                onJump,
              });
              return (
                <li key={annotation.id}>
                  <button
                    type="button"
                    data-spectral-part="item"
                    aria-pressed={annotation.id === activeAnnotationId}
                    disabled={disabled}
                    onClick={() => onSelect(annotation.id)}
                    style={{ '--spectral-annotation-color': color } as CSSProperties}
                  >
                    <span data-spectral-part="swatch" aria-hidden="true" />
                    <span data-spectral-part="item-text">
                      <span data-spectral-part="item-label">{label}</span>
                      <span data-spectral-part="item-detail">{detail}</span>
                    </span>
                  </button>
                  {action && (
                    <button
                      type="button"
                      data-spectral-part="playback-action"
                      data-spectral-action={action.kind}
                      aria-label={action.label}
                      title={action.label}
                      disabled={disabled || playbackDisabled}
                      onClick={action.invoke}
                    >
                      <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16">
                        <path d={action.iconPath} fill="currentColor" />
                      </svg>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p data-spectral-part="empty">No annotations yet.</p>
        )}
        <Button
          disabled={disabled || !selected}
          onClick={() => selected && onEdit(selected.id)}
        >
          Edit selected
        </Button>
      </section>
    );
  },
);

/** Host-controlled draft editing and native form attributes. */
export type AnnotationEditorProps = AnnotationEditorOptions &
  Omit<ComponentPropsWithoutRef<'form'>, keyof AnnotationEditorOptions | 'onSubmit'>;

/** Render the same controlled form inline or within a host popover. */
export const AnnotationEditor = forwardRef<HTMLFormElement, AnnotationEditorProps>(
  function AnnotationEditor(
    {
      draft,
      bounds,
      disabled,
      error,
      warning,
      onChange,
      onSave,
      onCancel,
      onDelete,
      onReveal,
      onUseSelection,
      ...props
    },
    ref,
  ) {
    const [validationError, setValidationError] = useState<string>();
    const hasTime = draft.kind !== 'frequency-range';
    const hasFrequency =
      draft.kind === 'frequency-range' || draft.kind === 'time-frequency';
    const change = <K extends keyof AnnotationDraft>(
      key: K,
      value: AnnotationDraft[K],
    ) => {
      setValidationError(undefined);
      onChange({ ...draft, [key]: value });
    };
    function numberField(key: AnnotationNumberFieldKey) {
      const { label, inputMode, step } = annotationNumberField(key, draft.kind);
      return (
        <label data-spectral-part="field">
          <span data-spectral-part="label">{label}</span>
          <input
            type="number"
            inputMode={inputMode}
            step={step}
            min="0"
            value={draft[key]}
            onChange={(event) => change(key, event.currentTarget.value)}
          />
        </label>
      );
    }

    return (
      <form
        {...props}
        ref={ref}
        aria-label={props['aria-label'] ?? 'Annotation editor'}
        data-spectral-component="annotation-editor"
        data-spectral-part="root"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const issue = annotationEditorError(draft, bounds);
          setValidationError(issue);
          if (!issue && !disabled) onSave(draft);
        }}
      >
        <header data-spectral-part="heading">
          <h3>{onDelete ? 'Edit annotation' : 'New annotation'}</h3>
          {onReveal && (
            <Button controlSize="sm" onClick={onReveal}>
              Reveal
            </Button>
          )}
        </header>
        <fieldset data-spectral-part="fields" disabled={disabled}>
          <label data-spectral-part="field">
            <span data-spectral-part="label">Label</span>
            <input
              data-spectral-part="label-input"
              value={draft.label}
              onChange={(event) => change('label', event.currentTarget.value)}
            />
          </label>
          <label data-spectral-part="field">
            <span data-spectral-part="label">Type</span>
            <Select
              controlSize="sm"
              aria-label="Type"
              value={draft.kind}
              onChange={(event) =>
                change('kind', event.currentTarget.value as AnnotationDraft['kind'])
              }
            >
              {annotationRegionOptions.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </label>
          {hasTime && (
            <div data-spectral-part="field-row">
              {numberField('startSeconds')}
              {draft.kind !== 'time-point' && numberField('endSeconds')}
            </div>
          )}
          {hasFrequency && (
            <>
              <div data-spectral-part="field-row">
                {numberField('minFrequencyHz')}
                {numberField('maxFrequencyHz')}
              </div>
              {bounds?.channelCount !== undefined ? (
                <label data-spectral-part="field">
                  <span data-spectral-part="label">Channel</span>
                  <Select
                    controlSize="sm"
                    aria-label="Channel"
                    value={draft.channelIndex}
                    onChange={(event) =>
                      change('channelIndex', event.currentTarget.value)
                    }
                  >
                    {annotationChannelOptions(bounds.channelCount).map(
                      ({ label, value }) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ),
                    )}
                  </Select>
                </label>
              ) : (
                numberField('channelIndex')
              )}
            </>
          )}
          {onUseSelection && (
            <Button controlSize="sm" onClick={onUseSelection}>
              Use current selection
            </Button>
          )}
          <div data-spectral-part="field">
            <span data-spectral-part="label">Color</span>
            <div role="group" aria-label="Annotation color" data-spectral-part="palette">
              {annotationPalette.map(({ label, color }) => (
                <button
                  key={color}
                  type="button"
                  aria-label={label}
                  title={label}
                  aria-pressed={draft.color?.toUpperCase() === color}
                  data-spectral-part="color-option"
                  style={{ '--spectral-annotation-color': color } as CSSProperties}
                  onClick={() => change('color', color)}
                />
              ))}
              <input
                aria-label="Custom color"
                type="color"
                data-spectral-part="custom-color"
                value={draft.color ?? '#A3A3A3'}
                onChange={(event) =>
                  change('color', event.currentTarget.value.toUpperCase())
                }
              />
            </div>
            <div data-spectral-part="color-details">
              <span>{draft.color ?? 'Theme'}</span>
              <Button
                variant="ghost"
                controlSize="sm"
                onClick={() => change('color', undefined)}
              >
                Theme default
              </Button>
            </div>
          </div>
        </fieldset>
        {(validationError || error) && (
          <p role="alert" data-spectral-part="feedback">
            {validationError || error}
          </p>
        )}
        {warning && <p data-spectral-part="feedback">{warning}</p>}
        <footer data-spectral-part="actions">
          {onDelete && (
            <span data-spectral-part="delete">
              <Button disabled={disabled} onClick={onDelete}>
                Delete
              </Button>
            </span>
          )}
          <Button onClick={onCancel}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={disabled}>
            {onDelete ? 'Save' : 'Create'}
          </Button>
        </footer>
      </form>
    );
  },
);
