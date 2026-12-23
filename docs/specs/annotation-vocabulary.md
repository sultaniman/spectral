# Spectral annotation vocabulary

Define the extension namespace for Spectral selectors as
`https://github.com/sultaniman/spectral/blob/main/docs/specs/annotation-vocabulary.md#`.
This document defines the terms at that stable project-relative IRI. Clients can use the
following inline context together with the Web Annotation context.

```json
[
  "http://www.w3.org/ns/anno.jsonld",
  {
    "spectral": "https://github.com/sultaniman/spectral/blob/main/docs/specs/annotation-vocabulary.md#"
  }
]
```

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

These names are Spectral extensions of the
[W3C Web Annotation Data Model](https://www.w3.org/TR/annotation-model/). The temporal
selector follows
[Media Fragments URI 1.0](https://www.w3.org/TR/media-frags/#naming-time).
