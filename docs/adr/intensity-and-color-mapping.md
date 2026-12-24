# Explicit intensity ranges and shared color maps

**Status** Accepted.

## Decision

Provide independent scalar intensity mapping and color sampling in
`@spectrals/visualization`. Use explicit display ranges and references, expose built-in
grayscale, viridis and magma palettes with custom RGBA stops, and generate deterministic,
caller-owned lookup tables for renderer parity.

## Context

The same stored spectrum can be shown at different display ranges and colors. Renderers
and custom visuals need consistent mappings that preserve the numerical source and apply
the same reference across channels and viewports. A shared table enables deterministic
quantized colors in Canvas2D and future GPU rendering.

## Intensity and dynamic range

`createIntensityMapper` supports two modes. `stored` maps finite scalar values in their
stored units, including already-converted dB. `decibels` accepts raw nonnegative magnitude
or power with explicit `reference` and `sourceQuantity`, reusing the
[core scalar converter](decibel-conversion.md) with a floor at `min(0, range.min)`. Zero
maps to the lowest intensity in raw-to-dB mode.

For display range `[min, max]`, clamp values to intensity zero at or below `min`, one at
or above `max`, and `(x - min) / (max - min)` in between. Clamp before subtraction to
avoid overflow. Require finite increasing endpoints and a representable span. Reject
nonfinite values and negative raw powers or magnitudes.

`createDecibelRange(maxDb, dynamicRangeDb)` produces
`{ min: maxDb - dynamicRangeDb, max: maxDb }` for a finite upper level and finite positive
width with representable endpoints. The caller selects the reference and upper level.
Intensity mapping preserves source buffers and applies no automatic peak scan or
viewport-dependent reference adjustment.

## Color maps and lookup tables

`createColorMap` accepts a built-in name or ordered custom stops consisting of a position
in `[0, 1]` and four integer RGBA bytes from 0 to 255. Stops must be strictly increasing
and include both endpoints. Snapshot the data. Clamp finite intensity to the unit
interval, interpolate encoded sRGB channels and straight alpha independently between
adjacent stops, then round to the nearest byte. Exact stops reproduce their specified
colors. Return independent RGBA tuples.

Viridis and magma contain 256 equally spaced samples rounded to sRGB bytes with opaque
alpha, from Nathaniel J. Smith and Stefan van der Walt, with Eric Firing for viridis. The
published palette data are distributed under CC0.
[Pinned source](https://github.com/BIDS/colormap/blob/bc549477db0c12b54a5928087552ad2cf274980f/colormaps.py) |
[CC0 license](https://creativecommons.org/publicdomain/zero/1.0/). The
[palette source file](../../packages/visualization/src/color-palettes.ts) records its
upstream blob and attribution.

`createLookupTable(size)` returns a fresh interleaved RGBA `Uint8Array` of `size >= 2`
samples at intensities `i / (size - 1)`, requiring a representable allocation length.
`lookupColorIndex(intensity, size)` chooses the nearest entry with
`round(clamp(intensity, 0, 1) * (size - 1))`. A consumer reads four bytes at `index * 4`.
Direct sampling interpolates at the supplied intensity and lookup tables quantize to their
sampling grid. Modifying a returned table leaves subsequent samples and tables unaffected.

## Verification

[Intensity mapping](../../packages/visualization/src/intensity.ts) |
[Color maps](../../packages/visualization/src/color-map.ts). Tests cover range clipping,
reference equivalence, floor behavior, custom interpolation/alpha, ownership, and
nearest-index mapping. All 256 rounded samples of each scientific palette were checked
against the pinned source. Browser integrations verify stored versus raw-to-dB intensity
and lookup-table colors for decoded STFT and Mel data.
