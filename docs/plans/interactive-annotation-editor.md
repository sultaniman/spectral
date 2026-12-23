# Interactive annotation editor

**Status** Implemented and verified. Public vocabulary hosting pending.

Related specifications and decisions are the
[product specification](../specs/spectral-product-and-technical-spec.md#38-controller-interaction-and-annotations),
[annotation vocabulary](../specs/annotation-vocabulary.md),
[Web Annotation interoperability](../adr/web-annotation-interoperability.md), and
[component building blocks plan](component-building-blocks.md#annotation-workflow).

## Selected interface

Use the [plot popover mockup](../mocks/annotation-editor-popover.png), the fourth design.
Keep a compact annotation list at the top of the existing analysis inspector, with Add,
Import, Export and Edit selected actions. The form opens as a popover beside the selected
region in the plot. The toolbar also offers Annotate selection for creation from the
current committed selection.

![Selected plot popover design](../mocks/annotation-editor-popover.png)

The form contains label, region type, relevant time and frequency bounds, applicable
channel, one palette color, and Save, Cancel, Delete and Reveal controls. Both playgrounds
follow the same layout and interaction policy.

## Current foundation

- `@spectral/annotations` provides four native region kinds, textual bodies, stable
  annotation IDs, and individual, page, and collection JSON-LD interchange. Imported
  records preserve their original documents and inherited contexts.
- The controller exposes immutable annotations through its snapshot and accepts
  collections with `setAnnotations`. It validates IDs, creates owned copies, and clears
  annotations when the source is replaced.
- `projectAnnotation` and `drawAnnotations` already render source-linked markers and
  regions, respecting the viewport and local channel. React and Solid mount
  `AnnotationLayer` in their playgrounds. The SVG renderer uses `currentColor` and 0.12
  fill opacity.
- Both playgrounds share a source session, and its local file identities currently change
  each time a file is opened.

## Annotation color

Store one optional color on the existing native annotation model.

```ts
interface Annotation {
  // Existing annotation fields.
  readonly color?: string;
}
```

A color is a validated six-digit RGB hex string. The playground offers a small qualitative
palette of distinguishable hues, a custom color input, and a theme-default option that
clears the field. The selected hex value is stored, so changing palette presets does not
change existing annotations.

The shared SVG annotation renderer derives all visual roles from the color.

| Role                     | Rendering                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------- |
| Region interior          | Base color at the existing 12% opacity                                                            |
| Region border and marker | Stronger same-hue shade, darker on light backgrounds and lighter where needed on dark backgrounds |
| Label background         | Solid, padded backing in the border shade                                                         |
| Label text               | Black or white selected for contrast against the backing                                          |

Use the existing theme colors when the property is omitted. Keep the label backing
readable regardless of the pixels underneath, including on markers. Keep opacity a
renderer default, with existing theme/style hooks for callers that need customization. The
label backing, shades and text contrast are derived presentation values shared by the
waveform and spectrogram; they require no additional interchange fields. Only render
validated colors and plain label text.

## Machine-readable annotation vocabulary

Publish Spectral's annotation vocabulary as JSON-LD using RDF Schema, with a durable
namespace independent of the Markdown documentation and Git branches. The repository is
owned by `sultaniman` on GitHub, so use its conventional GitHub Pages project location as
the proposed publication address. The endpoint is currently unverified and should be made
publicly resolvable before external release. See
[GitHub Pages project site URLs](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages),
[RDF Schema](https://www.w3.org/TR/rdf-schema/) and
[Web Annotation vocabulary extensions](https://www.w3.org/TR/annotation-vocab/#extensions).

| Resource        | Repository path                     | Publication address                                                  |
| --------------- | ----------------------------------- | -------------------------------------------------------------------- |
| Vocabulary      | `docs/ns/annotation.jsonld`         | `https://sultaniman.github.io/spectral/ns/annotation.jsonld`         |
| JSON-LD context | `docs/ns/annotation-context.jsonld` | `https://sultaniman.github.io/spectral/ns/annotation-context.jsonld` |
| Namespace       | —                                   | `https://sultaniman.github.io/spectral/ns/annotation.jsonld#`        |

The vocabulary will contain an RDF `@graph` defining the existing selectors as
`rdfs:Class` subclasses of `oa:Selector`, along with the following `rdf:Property`
definitions. Provide human-readable labels and descriptions, appropriate domains and
ranges, and the units and constraints for each term. Native TypeScript validation
continues to enforce finite ranges, channel indices and color syntax.

| Term                     | Semantics                                         |
| ------------------------ | ------------------------------------------------- |
| `FrequencyRangeSelector` | Selects a half-open source frequency interval     |
| `TimePointSelector`      | Selects a source-relative time marker             |
| `minFrequencyHz`         | Inclusive lower bound in hertz                    |
| `maxFrequencyHz`         | Exclusive upper bound in hertz                    |
| `channelIndex`           | Optional zero-based source channel                |
| `timeSeconds`            | Nonnegative source-relative time in seconds       |
| `color`                  | Optional six-digit RGB hex color on an Annotation |

The companion context binds `spectral` to the canonical namespace.

```json
{
  "@context": {
    "spectral": "https://sultaniman.github.io/spectral/ns/annotation.jsonld#"
  }
}
```

Continue embedding the prefix binding alongside the standard Web Annotation context in
exported documents, which makes the compact profile usable offline. Recognize the
published context URL using the same local mapping. Existing annotations using the
previous GitHub Markdown namespace remain importable. Unchanged imported documents retain
their original namespace, and canonical exports of native records use the new one. Support
both compact and full-IRI legacy terms, including inherited contexts in pages and
collections. Treat ambiguous or unfamiliar contexts as opaque documents through the
existing adapter.

The W3C Web Annotation Data Model defines presentation hints through `stylesheet` on an
Annotation and `styleClass` on a Specific Resource. Preserve imported standard styling
properties with the existing raw-document adapter. Spectral's `color` property uses the
new extension vocabulary. See [Styles](https://www.w3.org/TR/annotation-model/#styles) and
[JSON-LD context definitions](https://www.w3.org/TR/json-ld11/#context-definitions).

```json
{
  "@context": [
    "http://www.w3.org/ns/anno.jsonld",
    { "spectral": "https://sultaniman.github.io/spectral/ns/annotation.jsonld#" }
  ],
  "id": "urn:uuid:ad0c9915-027c-4c62-9c15-46c3960e9fa8",
  "type": "Annotation",
  "body": { "type": "TextualBody", "value": "Bird call", "purpose": "tagging" },
  "target": {
    "type": "SpecificResource",
    "source": "urn:spectral:playground:harmonic-study",
    "selector": {
      "type": "FragmentSelector",
      "conformsTo": "http://www.w3.org/TR/media-frags/",
      "value": "t=1.2,2.4",
      "refinedBy": {
        "type": "spectral:FrequencyRangeSelector",
        "spectral:minFrequencyHz": 1200,
        "spectral:maxFrequencyHz": 3200
      }
    }
  },
  "spectral:color": "#22D3EE"
}
```

Import accepts the compact or full-IRI color under the existing understood context rules.
Invalid or unrecognized styling uses the theme default while the imported document remains
available. The adapter continues to operate offline.

## Editor and API

Keep the controller's existing `getSnapshot`, `subscribe` and `setAnnotations` for
controlled collections. Add a few convenience actions using the same validation and
publication path.

```ts
addAnnotation(annotation: Annotation): void;
updateAnnotation(annotation: Annotation): void;
removeAnnotation(id: string): void;
setActiveAnnotation(id: string | undefined): void;
```

Updates replace an existing record by its stable ID. A separate active annotation ID
coordinates list and plot highlighting and is cleared if its record disappears. The
controller remains the source of committed native annotations.

Export standalone, controlled annotation components from both `@spectral/react` and
`@spectral/solid` so host applications can assemble their own annotation workspace.

| Component          | Responsibility                                                                                          |
| ------------------ | ------------------------------------------------------------------------------------------------------- |
| `AnnotationPanel`  | Collection list, active record, and Add, Edit, Import and Export actions                                |
| `AnnotationEditor` | Editable label, region bounds, channel and color, with Save, Cancel, Delete and optional Reveal actions |
| `AnnotationLayer`  | Existing plot overlay for the committed annotations and active focus                                    |

The panel receives the annotation collection and active ID through controlled props and
reports action requests through callbacks. The editor receives a draft and optional source
bounds through controlled props. Both components can mount independently of a plot,
player, or analysis inspector, with the established Spectral style hooks and accessible
controls. Host applications own persistence and file I/O and can bind to the existing
controller actions and selectors. Import and export callbacks are optional so the panel
also supports externally managed collections.

In both playgrounds, mount `AnnotationPanel` above the existing analysis inspector
controls and reuse `AnnotationEditor` in the plot-anchored popover. Host applications can
also compose the same editor inline alongside the panel. Share validation and annotation
operations and reuse the existing annotation layers, tools, selection geometry and
navigation APIs. Keep drafts local until Save.

- Create a region from a committed selection. Create markers at an explicit time or
  playhead and frequency-only regions from bounds. Allow all four region kinds via the
  form.
- Edit textual labels, physical bounds, applicable channel and color. The form can use the
  current selection as new bounds. Preserve other supported bodies and motivation when
  editing the displayed label.
- Activate an annotation from the list, highlight it across applicable plots, reveal its
  region through an explicit navigation action, or delete it. Activation is independent of
  playback selection.
- Play and stop annotations with time intervals using the existing recording transport.
  The row actions are optional host-controlled panel props. Jump to the timestamp of a
  point marker. The reusable `createAnnotationPlayback` helper in `@spectral/player`
  suspends selection following while playing an interval and restores ordinary playback
  policy afterwards.
- Import a JSON/JSON-LD annotation, page or collection and download the current
  collection. Report skipped duplicates, unsupported items and mismatched sources. Keep
  imported records by ID so unchanged supported records can be exported through the
  existing verbatim-preserving adapter. Edited imports are exported canonically, with a
  clear indication if extra imported metadata would be lost and access to the original
  document. Offer original-document download for opaque items and unresolved links.

### Popover behavior

- Selecting a list row activates the record and coordinates its highlight across the
  linked plots. Edit selected opens the editor. Add and Annotate selection open a
  new-record draft. One editor is open per workspace, including stereo comparison.
- Use existing plot handles, local channel and scales with `projectAnnotation` to locate
  the active region or marker. Anchor the editor to the visible annotation geometry, using
  the originating plot when known, or the applicable spectrogram/waveform otherwise.
  Position beside the region and flip or shift to stay within the workspace. An off-screen
  annotation remains editable from the list with a bounded fallback position and Reveal
  action.
- Reposition while the viewport, plot size or layout changes. Use Ark UI's existing
  controlled popover primitives and virtual anchor positioning
  (`positioning.getAnchorRect`) in the framework adapters for open state, focus, keyboard
  dismissal and placement. Keep the popover nonmodal and allow outside plot interaction
  while the draft is open. Keep the form and shared position calculation small. On
  constrained screens use the available workspace width and keep controls reachable. See
  [Ark UI popover](https://ark-ui.com/docs/components/popover#placement).
- Preserve the draft during navigation and resize. Save commits once, Cancel or Escape
  discards the draft, and focus returns to the triggering control. Interactive form
  elements own their pointer and keyboard events so a field edit does not pan, zoom, seek
  or resize the plot selection. Source replacement clears the editor with the committed
  source state.
- Keep `AnnotationLayer` pointer-transparent by default. With `annotationInteraction`,
  clicking a region or label selects the annotation and the active interval exposes resize
  handles. Clicking a resize handle opens the editor with the current geometry. The list
  and toolbar remain accessible entry points. Valid draft changes update the annotation
  preview in linked plots; Save commits the draft and Cancel restores the committed
  geometry.

Use a stable content-derived source identifier in the browser playground. The loaded
sample retains its current ID. Keep the editor scoped to the current source, and give the
user an export opportunity before discarding annotations when replacing the recording.
Applications can continue to provide and persist collections through the public controller
APIs.

## Implementation tasks

### 1. Stable source identity

- [x] Derive local recording identity from SHA-256 of the existing encoded buffer before
      decoding. Retain the current sample IRI. Guard asynchronous source replacements; use
      a session identity where the browser digest capability is unavailable.
- [x] Verify reopening identical bytes yields the same identity, different bytes yield
      different identities and stale requests cannot replace a newer source. Extend the
      shared source-session tests and exercise reopening audio in the browser.

### 2. Vocabulary and interoperability

- [x] Create the JSON-LD RDF vocabulary and companion context at the stable namespace
      paths. Define the two selector classes and five properties, document their
      semantics, and validate the vocabulary graph and context with a standards-based
      JSON-LD parser during development.
- [x] Update the adapter's canonical namespace and inline context generation. Recognize
      the published context locally, accept the previous Markdown namespace and its full
      IRIs, preserve legacy documents verbatim and use the new namespace for native
      exports. Test individual, page and collection round trips, inherited contexts and
      conflicting namespace aliases.
- [x] Prepare the files for the eventual documentation host. The browser package uses its
      local compact profile throughout development and deployment.
- [ ] At public release, verify the vocabulary and context URLs resolve with appropriate
      JSON-LD or JSON content types.

### 3. Color model and rendering

- [x] Add optional `color` to annotation construction, validation, projection and Web
      Annotation interchange. Preserve existing context, snapshot and round-trip behavior
      and default theme appearance.
- [x] Derive region, border and label styles in the existing SVG renderer. Use an opaque
      label backing and verify at least 4.5:1 text contrast against it. Keep marker and
      region geometry, source/channel filtering, label text and independent layer
      invalidation.
- [x] Verify legacy records, compact/full-IRI color round trips, malformed and ambiguous
      color handling, light/dark themes, labels over waveform and spectrogram and external
      CSS styling. Keep theme-derived opacity and label colors out of the stored model.

### 4. Controller operations

- [x] Implement add, replace-by-ID update, remove and active focus through the current
      snapshot publication path. Preserve `setAnnotations` and validate missing/duplicate
      IDs, source replacement and immutable snapshots.
- [x] Project active focus to the existing annotation overlay. Reuse existing view
      navigation actions and keep ordinary playback selection independent.
- [x] Verify controller and viewer tests, including no raster redraw from annotation edits
      alone.

### Checkpoint: annotation foundation

- [x] Stable source identities, the new machine-readable vocabulary, legacy and canonical
      annotation interchange, controller actions and annotation layers pass focused tests.

### 5. Standalone annotation components and playground popover editor

- [x] Export controlled `AnnotationPanel` and `AnnotationEditor` from both framework
      packages. Verify standalone mounting with an externally supplied collection, no plot
      or player, and application-controlled actions and style hooks.
- [x] Mount the panel above the existing analysis inspector controls, and add Annotate
      selection to the toolbar in both main playgrounds. Support activation, Add and Edit
      selected through the controlled editor state.
- [x] Compose the reusable editor inside the compact popover and attach it to the
      annotation or selection geometry using the existing plot handles. Implement one
      popup per workspace, anchor updates, viewport bounds, responsive fallback, keyboard
      dismissal, focus restoration and event isolation. Match the selected mockup using
      existing theme tokens and controls.
- [x] Verify creation, editing, cancellation, deletion, reveal and palette changes for all
      region types. Test the popover with linked plots, channel comparison, an off-screen
      region, viewport changes, touch and keyboard use, logarithmic frequency display and
      a source replacement.

### 6. Playground import/export

- [x] Wire import/export to the existing individual, page and collection adapters. Use the
      existing stable IDs to skip duplicates, export unchanged imported annotations from
      their preserved documents, and clearly identify canonical conversion when an edited
      import contains additional metadata. Preserve original documents for download and
      keep linked pages and remote contexts opaque through the offline adapter.
- [x] Exercise the complete workflow in both frameworks, including invalid bounds, source
      mismatch, source replacement, imported styles and exported/reimported colors and
      labels. Test a legacy namespace collection and a canonical collection using the
      local or published context identifier.

### 7. Documentation and verification

- [x] Update the annotation vocabulary Markdown documentation, product specification, ADR,
      and package examples to refer to the machine-readable vocabulary and stable
      namespace. Document standalone panel/editor composition, external collection
      control, annotation color, palette behavior and file interchange.
- [x] Run focused Vitest suites for annotations, visualization, controller, viewer and
      shared playground code, plus `pnpm typecheck`, `pnpm build` and the relevant
      Playwright annotation, playground interaction, theme and responsive layout tests.
- [x] Record accepted architectural decisions in the ADRs and verification in this plan.

## Verification

- `pnpm test` passed all 1,017 unit and numerical tests.
- `pnpm typecheck`, `pnpm build`, and the browser test TypeScript check passed.
- `pnpm test:browser` passed all 71 Chromium tests, including live field previews, direct
  annotation hits, interval resize gestures, stationary handle release, annotation
  playback and selection independence, and standalone public component tests.
- RDFLib parsed the vocabulary graph and companion context, including numeric values with
  integer and double datatypes.

The vocabulary and context files are ready for a documentation host. Public availability
remains a release task; the local adapter recognizes the specified namespace and context.

### Deferred enhancement

Point markers remain editable through their time field. A direct marker movement gesture
can be added separately.
