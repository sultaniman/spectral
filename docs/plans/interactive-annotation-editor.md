# Interactive annotation editor

**Status** Implementation complete. Vocabulary hosting remains a release task.

## Selected interface

Both playgrounds use a list in the inspector and an editor anchored beside the region or
marker. The standalone `AnnotationPanel` and `AnnotationEditor` also work without a plot.
See the [component decision](../adr/component-styling-and-ark-ui.md) and
[playground guide](../../apps/README.md).

![Selected plot popover design](../mocks/annotation-editor-popover.png)

## Decisions

- The controller owns committed annotations and focus. The editor publishes a transient
  preview across linked plots. Save commits the draft. Cancel or Escape discards it.
- In selection mode, click a region or label to select it. Clicking a resize handle opens
  the editor. Dragging a handle updates the draft. Annotation editing preserves the
  playback selection.
- The nonmodal popover follows the originating plot when visible. It stays within the
  workspace and restores focus on dismissal. Off-screen records remain editable from the
  list.
- Store one optional six-digit RGB color. The renderer uses 12% region fill opacity,
  derives a theme-dependent border shade, and chooses label text for contrast against its
  opaque backing.
- The playground uses a SHA-256 digest of local encoded bytes for source identity when
  available. The fallback lasts for the session. If the current source has annotations,
  imports, or a draft, replacing it prompts for confirmation.
- Imports preserve original documents. Unchanged records retain their original namespace.
  Edits export with the canonical inline context. See the
  [interoperability decision](../adr/web-annotation-interoperability.md).
- `createAnnotationPlayback` plays committed time intervals or seeks to markers through
  the shared player. Interval playback preserves the ordinary selection. See the
  [player decision](../adr/composable-audio-player.md).

## Follow-ups

- [ ] At public release, verify that the two URLs in the
      [vocabulary spec](../specs/annotation-vocabulary.md) resolve with JSON-LD or JSON
      content types.
- [ ] Consider direct marker dragging. Markers can already be moved through the time
      field.

## Verification

The implementation passed 1,017 unit and numerical tests, 71 Chromium tests, type checks,
and workspace builds. Browser coverage includes standalone controls, import and export,
live previews, direct resizing, and playback. RDFLib parsed the vocabulary and context,
including integer and double values.
