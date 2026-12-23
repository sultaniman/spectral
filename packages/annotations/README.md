# `@spectral/annotations`

Native time and frequency annotations and Web Annotation interchange, independent of
rendering and frameworks.

```ts
import {
  createAnnotation,
  createTextualBody,
  exportWebAnnotation,
  importWebAnnotation,
} from '@spectral/annotations';

const annotation = createAnnotation({
  id: 'urn:example:annotation-1',
  source: 'https://example.org/audio.wav',
  region: { kind: 'time-range', timeSeconds: { min: 1.2, max: 2.4 } },
  body: createTextualBody('Call', { purpose: 'tagging' }),
  color: '#22D3EE',
});
const document = exportWebAnnotation(annotation);
const imported = importWebAnnotation(document);
```

`createAnnotation` validates and snapshots a region, optional body, motivation and color.
If no ID is supplied, it generates a UUID using browser cryptographic randomness. Regions
can be time points, time ranges, frequency ranges, or time-frequency ranges; frequency
regions may identify a channel. `annotationRegionFromSelection` converts a time or
time-frequency selection. Ranges must be finite, nonnegative, and nonempty; IDs and
sources must be absolute IRIs.

The optional color is a six-digit RGB hex string normalized to uppercase. Omit it to use
the renderer's default theme color. `createAnnotationDraft(annotation)` initializes
controlled editor inputs. `annotationDraftRegion(draft, bounds)` validates their region,
and `annotationFromDraft(draft, source, previous, bounds)` commits the form to a native
annotation. Updates preserve the previous ID, motivation and other body resources.

For UI composition, use the controlled `AnnotationPanel` and `AnnotationEditor` in the
React or Solid adapter. `createAnnotationPlayback` in
[@spectral/player](../player/README.md#annotation-playback) handles interval playback and
marker navigation from committed annotations.

`importWebAnnotation` preserves a copy of the input document and exposes an `annotation`
only when its context and selectors can be interpreted safely. Unsupported documents can
therefore round-trip without an invented native region. Import never fetches a remote
JSON-LD context. `exportWebAnnotation` serializes native values or copies preserved
documents, retaining inherited context. Corresponding page and collection import/export
functions support embedded pages and preserve imported documents. Inputs and returned
document snapshots are copied; callers own the returned values.

The adapter recognizes the canonical namespace and companion context, as well as legacy
Markdown-based namespace terms. Native exports include the canonical inline context for
offline use. Unknown and malformed imported styling remains in the raw document.

See the [interoperability decision](../../docs/adr/web-annotation-interoperability.md),
the [annotation vocabulary](../../docs/specs/annotation-vocabulary.md), and [tests](test/)
for supported selectors, context handling, and round trips.
