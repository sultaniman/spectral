/** Shared presentation and controlled inputs for framework annotation controls. */

import {
  annotationDraftRegion,
  annotationTextualLabel,
  isAnnotationColor,
  type Annotation,
  type AnnotationDraft,
  type AnnotationDraftBounds,
  type AnnotationRegion,
} from '@spectrals/annotations';

export type { AnnotationDraft, AnnotationDraftBounds } from '@spectrals/annotations';

/** Controlled collection and optional host file and playback actions. */
export interface AnnotationPanelOptions {
  /** Committed annotation records owned by the host. */
  readonly annotations: readonly Annotation[];
  /** Selected annotation, independent of the currently playing interval. */
  readonly activeAnnotationId?: string;
  /** Disable annotation editing, selection, import, and playback. */
  readonly disabled?: boolean;
  /** Annotation currently playing or starting, as reported by the host. */
  readonly playingAnnotationId?: string;
  /** Disable playback actions independently of annotation selection and editing. */
  readonly playbackDisabled?: boolean;
  /** Request selection of the given annotation ID. */
  readonly onSelect: (id: string) => void;
  /** Request a new annotation draft. */
  readonly onAdd: () => void;
  /** Request editing of the selected annotation. */
  readonly onEdit: (id: string) => void;
  /** Request a host-managed annotation import. */
  readonly onImport?: () => void;
  /** Request a host-managed export of the committed collection. */
  readonly onExport?: () => void;
  /** Request playback of the time bounds of a time-range or time-frequency annotation. */
  readonly onPlay?: (id: string) => void;
  /** Request stopping the pending or playing annotation identified by playingAnnotationId. */
  readonly onStop?: (id: string) => void;
  /** Request seeking to the time of a marker annotation. */
  readonly onJump?: (id: string) => void;
}

/** Controlled draft and host actions, usable inside or outside a plot. */
export interface AnnotationEditorOptions {
  /** The current draft, including raw text from numeric inputs. */
  readonly draft: AnnotationDraft;
  /** Optional source duration, frequency limit, and channel count for validation. */
  readonly bounds?: AnnotationDraftBounds;
  /** Disable draft inputs and commit and delete actions. */
  readonly disabled?: boolean;
  /** Host error displayed in the editor's alert. */
  readonly error?: string;
  /** Host-provided informational warning. */
  readonly warning?: string;
  /** Receive draft changes, including incomplete numeric input. */
  readonly onChange: (draft: AnnotationDraft) => void;
  /** Receive the validated draft for the host to commit. */
  readonly onSave: (draft: AnnotationDraft) => void;
  /** Request discarding the draft. */
  readonly onCancel: () => void;
  /** Request deletion of an existing annotation and enable edit mode in the form. */
  readonly onDelete?: () => void;
  /** Request navigation to the draft's annotation region. */
  readonly onReveal?: () => void;
  /** Request replacing draft coordinates with the host's current selection. */
  readonly onUseSelection?: () => void;
}

/** Distinct base colors for persistent annotations. */
export const annotationPalette = [
  { label: 'Amber', color: '#EAB308' },
  { label: 'Green', color: '#4ADE80' },
  { label: 'Cyan', color: '#22D3EE' },
  { label: 'Blue', color: '#60A5FA' },
  { label: 'Violet', color: '#A78BFA' },
  { label: 'Rose', color: '#F472B6' },
] as const;

/** Region choices shared by both native forms. */
export const annotationRegionOptions = [
  { value: 'time-range', label: 'Time range' },
  { value: 'time-frequency', label: 'Time + frequency' },
  { value: 'time-point', label: 'Time marker' },
  { value: 'frequency-range', label: 'Frequency range' },
] as const satisfies readonly { value: AnnotationRegion['kind']; label: string }[];

const annotationNumberFields = {
  startSeconds: { label: 'Start (s)', inputMode: 'decimal', step: 0.001 },
  endSeconds: { label: 'End (s)', inputMode: 'decimal', step: 0.001 },
  minFrequencyHz: { label: 'Min (Hz)', inputMode: 'decimal', step: 0.01 },
  maxFrequencyHz: { label: 'Max (Hz)', inputMode: 'decimal', step: 0.01 },
  channelIndex: { label: 'Channel index (optional)', inputMode: 'numeric', step: 1 },
} as const satisfies Partial<
  Record<
    keyof AnnotationDraft,
    { label: string; inputMode: 'decimal' | 'numeric'; step: number }
  >
>;

/** Draft keys edited through native numeric inputs. */
export type AnnotationNumberFieldKey = keyof typeof annotationNumberFields;

/** Shared labels, keyboard modes, and step sizes for the numeric annotation fields. */
export function annotationNumberField(
  key: AnnotationNumberFieldKey,
  kind?: AnnotationDraft['kind'],
): { label: string; inputMode: 'decimal' | 'numeric'; step: number } {
  const field = annotationNumberFields[key];
  return {
    ...field,
    label: key === 'startSeconds' && kind === 'time-point' ? 'Time (s)' : field.label,
  };
}

/** Channel choices for a recording with a known channel count. */
export function annotationChannelOptions(
  channelCount: number,
): { value: string; label: string }[] {
  const names = channelCount === 2 ? ['Left', 'Right'] : undefined;
  return [
    { value: '', label: 'All channels' },
    ...Array.from({ length: channelCount }, (_, index) => ({
      value: String(index),
      label: names?.[index] ?? `Channel ${index + 1}`,
    })),
  ];
}

/** Format physical annotation coordinates for a compact list. */
export function annotationRow(annotation: Annotation): {
  label: string;
  detail: string;
  color?: string;
} {
  const { region } = annotation;
  const parts: string[] = [];

  if ('timeSeconds' in region) {
    const time = region.timeSeconds;
    parts.push(
      typeof time === 'number'
        ? `${time.toFixed(2)} s`
        : `${time.min.toFixed(2)}–${time.max.toFixed(2)} s`,
    );
  }

  if ('frequencyHz' in region) {
    const { min, max } = region.frequencyHz;
    parts.push(`${min.toFixed(0)}–${max.toFixed(0)} Hz`);
    if (region.channelIndex !== undefined) parts.push(`Ch ${region.channelIndex + 1}`);
  }

  return {
    label: annotationTextualLabel(annotation.body) || 'Untitled',
    detail: parts.join(' · '),
    ...(isAnnotationColor(annotation.color) ? { color: annotation.color } : {}),
  };
}

/** Resolve the host action and its presentation for an annotation's region kind. */
export function annotationPlaybackAction(
  annotation: Annotation,
  label: string,
  {
    playingAnnotationId,
    onPlay,
    onStop,
    onJump,
  }: Pick<AnnotationPanelOptions, 'playingAnnotationId' | 'onPlay' | 'onStop' | 'onJump'>,
):
  | {
      kind: 'play' | 'stop' | 'jump';
      label: string;
      iconPath: string;
      invoke: () => void;
    }
  | undefined {
  if (annotation.region.kind === 'frequency-range') return undefined;

  if (annotation.region.kind === 'time-point')
    return (
      onJump && {
        kind: 'jump',
        label: `Jump to ${label}`,
        iconPath: 'M3 3.5 10 8l-7 4.5zM11 3h2v10h-2z',
        invoke: () => onJump(annotation.id),
      }
    );

  if (annotation.id === playingAnnotationId)
    return (
      onStop && {
        kind: 'stop',
        label: `Stop ${label}`,
        iconPath: 'M4 4h8v8H4z',
        invoke: () => onStop(annotation.id),
      }
    );

  return (
    onPlay && {
      kind: 'play',
      label: `Play ${label}`,
      iconPath: 'M4 3l9 5-9 5z',
      invoke: () => onPlay(annotation.id),
    }
  );
}

/** Validate an editor draft before the host commits it. */
export function annotationEditorError(
  draft: AnnotationDraft,
  bounds?: AnnotationDraftBounds,
): string | undefined {
  try {
    annotationDraftRegion(draft, bounds);
    if (draft.color !== undefined && !isAnnotationColor(draft.color))
      return 'Enter a six-digit RGB color';
  } catch (error) {
    return error instanceof Error ? error.message : 'Invalid annotation';
  }

  return undefined;
}
