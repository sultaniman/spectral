# Spectral annotation vocabulary

The canonical namespace for Spectral selectors and annotation color is
`https://sultaniman.github.io/spectral/ns/annotation.jsonld#`. The
[machine-readable RDF vocabulary](../ns/annotation.jsonld) and its
[JSON-LD context](../ns/annotation-context.jsonld) define the terms and prefix binding.
Their planned publication addresses are
`https://sultaniman.github.io/spectral/ns/annotation.jsonld` and
`https://sultaniman.github.io/spectral/ns/annotation-context.jsonld`. Public resolution
and content types need verification before external release.

Clients can use the following inline context together with the Web Annotation context.

```json
[
  "http://www.w3.org/ns/anno.jsonld",
  {
    "spectral": "https://sultaniman.github.io/spectral/ns/annotation.jsonld#"
  }
]
```

The offline adapter recognizes the companion context URL locally. It also interprets the
previous Markdown-based namespace
`https://github.com/sultaniman/spectral/blob/main/docs/specs/annotation-vocabulary.md#`.
Both namespaces support the compact and full-IRI selector forms, including inherited
contexts in annotation pages and collections. Preserved imported records retain their
original documents and native records serialize with the canonical namespace. Conflicting
selector values and unfamiliar or ambiguous context definitions keep records opaque.

## FrequencyRangeSelector

`spectral:FrequencyRangeSelector` identifies a frequency interval in the annotated audio
source. It can be a selector on a `SpecificResource` or the refinement of a temporal
`FragmentSelector`.

| Property                  | Meaning                                                      |
| ------------------------- | ------------------------------------------------------------ |
| `spectral:minFrequencyHz` | Inclusive lower bound in hertz.                              |
| `spectral:maxFrequencyHz` | Exclusive upper bound in hertz.                              |
| `spectral:channelIndex`   | Optional zero-based ordinal in the source PCM channel order. |

Both frequency bounds are finite JSON numbers with `0 <= min < max`. The channel index,
when supplied, is a nonnegative safe integer. Without it, the selector applies to all
source channels. The frequency bounds are independent of transform bins and display
scales.

## TimePointSelector

`spectral:TimePointSelector` represents a single marker in the source audio timeline. Its
required `spectral:timeSeconds` property is a finite nonnegative JSON number in seconds.
Markers apply to all source channels. Time intervals use the standard temporal Media
Fragments selector with finite start and end times instead.

## Annotation color

`spectral:color` is an optional presentation property on an Annotation. Its value is a
string with a leading hash and six RGB hexadecimal digits, such as `#22D3EE`. Native
construction normalizes colors to uppercase. Omit the property to use the renderer's theme
color. The renderer uses 12% fill opacity and derives the border shade and label contrast
from the stored color.

Imports interpret supported compact and full-IRI color properties in the understood
context. Invalid, unrecognized or conflicting colors fall back to the theme default. The
original document retains imported presentation properties, including standard Web
Annotation `stylesheet` and `styleClass`.

These names are Spectral extensions of the
[W3C Web Annotation Data Model](https://www.w3.org/TR/annotation-model/). The temporal
selector follows
[Media Fragments URI 1.0](https://www.w3.org/TR/media-frags/#naming-time).
