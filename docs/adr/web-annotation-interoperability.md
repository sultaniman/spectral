# Web Annotation interoperability

**Status** Accepted.

## Decision

Implement the native annotation model and a compact Web Annotation JSON-LD adapter in the
private, dependency-free `@spectral/annotations` package. Annotations reference an audio
source IRI and use physical time and frequency coordinates. The visualization package
projects native annotations into view geometry, and the SVG package draws persistent
overlay groups.

## Context

Spectral needs source-relative markers and regions that retain their meaning through zoom,
display scale changes, and different analysis parameters. Standard temporal fragments
already express audio intervals. Frequency and point markers need additional terms with
defined units and channel semantics.

The following libraries were evaluated.

- [Annotorious](https://annotorious.dev/guides/data-model/) provides an image annotation
  model and W3C image adapter. Its geometric target model is suited to image coordinates.
- [jsonld.js](https://github.com/digitalbazaar/jsonld.js/) provides general JSON-LD
  expansion, compaction, and browser builds. It remains an option when a consumer requires
  general context processing.
- [Media-Fragments-URI](https://github.com/tomayac/Media-Fragments-URI/) parses media
  fragment URIs. The supported finite temporal-range syntax is small and can be handled
  directly in the adapter.

Native region validation and the extension selectors are specific to Spectral. The compact
profile keeps the browser library dependency-free and preserves its ability to operate
offline.

## Consequences

- Create annotations with a caller-provided absolute source IRI, an optional annotation
  IRI, a region, and optional Web Annotation body resources and motivation. If no
  annotation IRI is supplied, creation generates a UUID URN once. The caller manages
  source identity and persistence, including local recordings.
- The native region variants are a time point, time interval, frequency interval, and
  time-frequency interval. Ranges are half-open and use finite nonnegative coordinates.
  Frequency-bearing annotations can restrict a zero-based source channel. The
  [annotation vocabulary](../specs/annotation-vocabulary.md) defines the extension IRIs
  and semantics.
- The [machine-readable vocabulary](../ns/annotation.jsonld) publishes RDF Schema classes
  and properties under `https://sultaniman.github.io/spectral/ns/annotation.jsonld#`. The
  companion [JSON-LD context](../ns/annotation-context.jsonld) binds the Spectral prefix.
  Canonical exports embed the prefix with the Web Annotation context. Imports recognize
  the companion context URL locally and interpret both canonical and previous
  Markdown-based namespace IRIs, including inherited contexts. Each preserved imported
  record retains its original namespace. Publication and external URL verification are
  still pending.
- A time interval uses a `FragmentSelector` with a finite NPT start and end. A
  time-frequency region refines it with `spectral:FrequencyRangeSelector`. A
  frequency-only region uses that selector directly. A time point uses
  `spectral:TimePointSelector`.
  [Fragment selectors](https://www.w3.org/TR/annotation-model/#fragment-selector),
  [temporal fragments](https://www.w3.org/TR/media-frags/#naming-time).
- An annotation can carry one optional six-digit RGB hex color, normalized to uppercase by
  native construction. Its canonical interchange property is `spectral:color`. Invalid or
  conflicting color data uses the default theme while the original record remains
  available for export. The renderer derives region and label styles from the color.
- Import interprets supported compact Annotation objects with the standard Web Annotation
  context and the defined extension vocabulary. It also recognizes direct audio IRIs
  carrying a supported finite temporal fragment. Unknown contexts, selectors, and
  refinements remain opaque JSON. Imported records expose both their original document
  snapshot and an optional native annotation. Exporting the record preserves that
  snapshot. Exporting a native annotation creates a canonical supported document. General
  JSON-LD expansion and remote context or page resolution are left to the consuming
  application.
- Export ordered bulk records as `AnnotationPage` objects or an `AnnotationCollection`
  with one embedded page. Callers provide stable collection and page IDs. Imports preserve
  linked pages, unknown items, and metadata in the raw document, and expose recognized
  embedded annotations for projection. Extracted embedded records inherit their contexts
  when exported independently.
  [Collections and pages](https://www.w3.org/TR/annotation-model/#collections).
- `projectAnnotation` filters by source and optional channel, then projects visible
  markers and regions through the existing coordinate and selection calculations.
  Frequency-only annotations appear in spectrograms. Time-frequency regions appear as time
  spans in waveforms. The SVG renderer draws text labels using the first recognized
  textual body and preserves application styling and independent plot redraws.

## Verification

Tests cover all four region types, generated identifiers, tiny decimal timestamps, source
channel zero, invalid inputs, context handling, opaque and metadata round trips, bulk
ordering and linked pages, and shared overlay geometry. Annotation package regressions
cover color normalization and rejection, invalid imported styles, canonical and legacy
compact and full IRIs, the published context identifier, inherited contexts and mixed
legacy and canonical bulk exports.

RDFLib parsed the JSON-LD vocabulary as 33 RDF triples and expanded a compact color
property through the local companion context to its canonical IRI. The annotation
package's 38 focused tests, TypeScript check and browser-targeted build passed.
