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

`createAnnotation` validates and copies the input. Omit the ID to generate a UUID using
browser cryptographic randomness. Regions can be time points, time ranges, frequency
ranges, or time-frequency ranges. Frequency regions may specify a channel.
`annotationRegionFromSelection` converts time and time-frequency selections. Use finite,
nonnegative, nonempty ranges and absolute IRIs for the ID and source.

The optional color is a six-digit RGB hex string normalized to uppercase. Omit it to use
the renderer's default theme color. `createAnnotationDraft(annotation)` initializes
controlled editor inputs. `annotationDraftRegion(draft, bounds)` validates their region,
and `annotationFromDraft(draft, source, previous, bounds)` commits the form to a native
annotation. Updates preserve the previous ID, motivation and other body resources.

For UI composition, use the controlled `AnnotationPanel` and `AnnotationEditor` in the
React or Solid adapter. `createAnnotationPlayback` in
[@spectral/player](../player/README.md#annotation-playback) handles interval playback and
marker navigation from committed annotations.

`importWebAnnotation` copies the input document and interprets supported contexts and
selectors offline. Export the imported record to preserve its document and inherited
context, including unsupported selectors. Export the native `annotation` to produce the
canonical profile. Page and collection functions also handle embedded pages. The caller
owns the returned copies.

The adapter recognizes the canonical namespace and companion context, as well as legacy
Markdown-based namespace terms. Native exports include the canonical inline context for
offline use. Unknown and malformed imported styling remains in the raw document.

See the [interoperability decision](../../docs/adr/web-annotation-interoperability.md),
the [annotation vocabulary](../../docs/specs/annotation-vocabulary.md), and [tests](test/)
for supported selectors, context handling, and round trips.
