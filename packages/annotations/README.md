# `@spectrals/annotations`

Create time markers, time ranges, frequency ranges, and time-frequency regions for a
recording. Import and export them as Web Annotation JSON-LD.

## Save a time range

```ts
import {
  createAnnotation,
  createTextualBody,
  exportWebAnnotation,
  importWebAnnotation,
} from '@spectrals/annotations';

const annotation = createAnnotation({
  id: 'urn:example:annotation-1',
  source: 'https://example.org/audio.wav',
  region: { kind: 'time-range', timeSeconds: { min: 1.2, max: 2.4 } },
  body: createTextualBody('Call', { purpose: 'tagging' }),
  color: '#22D3EE',
});
const jsonLd = exportWebAnnotation(annotation);
const imported = importWebAnnotation(jsonLd);
```

Use absolute IRIs for the annotation ID and recording source. For local files, keep a
stable recording identity across visits. A temporary blob URL expires. Intervals include
the start and exclude the end. Use seconds for time and hertz for frequency. An omitted
channel index applies to all channels. `annotationRegionFromSelection` converts a plot
selection to a region. Omit the annotation ID to generate one automatically.

Color is optional. Supply a six-digit RGB hex string, or omit it to use the renderer's
theme color.

## Wire an annotation editor

The React and Solid adapters provide `AnnotationPanel` and `AnnotationEditor`. Both use
state supplied by your app and can render on their own.

1. Pass the panel `annotations` and `activeAnnotationId`. Update the active ID in
   `onSelect`. In `onAdd`, create a draft with `createAnnotationDraft()`. In `onEdit`,
   find the selected record by ID and pass it to `createAnnotationDraft(record)`.
2. Pass the draft to `AnnotationEditor`. Store updates from `onChange` so the editor can
   keep partially typed values. Pass `bounds` with the recording duration, maximum
   frequency, and channel count when available.
3. In `onSave`, call `annotationFromDraft(draft, source, previous, bounds)`. Pass the
   original record as `previous` when editing to preserve its ID, motivation, and other
   body resources. Commit the returned annotation and close the editor. In `onCancel`,
   discard the draft.

For live previews, turn valid drafts into temporary records and call
`controller.setAnnotationPreview`. Clear the preview when you close the editor. Examples
of both adapters are in the
[standalone annotation tests](https://github.com/sultaniman/spectral/blob/main/tests/browser/standalone-annotations.spec.ts).
To play saved intervals or jump to markers, wire the
[annotation playback callbacks](https://github.com/sultaniman/spectral/blob/main/packages/player/README.md#annotation-playback).

## Import or export a collection

`importWebAnnotation` copies the document and sets `imported.annotation` when it can
interpret the record. Export the imported record to preserve its original document and
inherited context. Export the native annotation to produce canonical JSON-LD.

Use `importWebAnnotationPage` and `importWebAnnotationCollection` for bulk imports.
Collections can include an embedded first page. Resolve linked pages in your app before
importing them. To export a collection, pass `id`, `pageId`, and an array of native or
imported records as `items` to `exportWebAnnotationCollection`.

See the
[annotation vocabulary](https://github.com/sultaniman/spectral/blob/main/docs/specs/annotation-vocabulary.md)
and
[interoperability decision](https://github.com/sultaniman/spectral/blob/main/docs/adr/web-annotation-interoperability.md)
for selectors, legacy namespaces, and round trips.
