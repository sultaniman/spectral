# Shared timeline navigation and granular selectors

**Status** Accepted.

## Context

The [headless controller](headless-controller.md) originally derived its time range from
the spectrogram viewport or the known source duration. The
[React and Solid bindings](react-and-solid-bindings.md) expose the complete snapshots of
the controller and player. Independent waveform navigation and small controls require a
time domain before analysis is available and subscriptions to selected values.

## Decision

Make the shared `ControllerSnapshot.timeRange` independently navigable. `setTimeRange`,
`zoomTime`, `panTime` and `fitTime` work with known source durations and with precomputed
spectrogram results. Existing viewport operations also support time navigation when a
source has no spectral result. The renderer-independent `createTimeNavigation` helper in
`@spectral/visualization` shares range validation and normalized zoom/pan calculations
with the existing [viewport model](viewport-navigation.md).

Keep `sourceDurationSeconds` separate from the displayed range, which can include
transform padding. When analysis arrives or the applicable domain changes, preserve the
current time window where possible and clamp it to valid bounds. An untouched full-source
view expands to the full spectral extent on first result. A replacement with the same
explicit source identity preserves the window where possible. A different or absent
identity retains the source reset policy. Tiled analysis follows the shared viewport after
a time navigation action. An unknown or empty domain has no time range.

Add `useSpectralSelector` and `usePlayerSelector` to the React binding, and
`createSpectralSelector` and `createPlayerSelector` to Solid. Each accepts a snapshot
selector, an optional equality function (default `Object.is`) and the optional explicit
state owner in the native framework form. Equal projected values retain their previous
identity. React uses cached `useSyncExternalStore` selection and committed-value reuse.
Solid uses its owner-bound snapshot subscription and memo equality, including reactive
selector dependencies. Full snapshot APIs remain available.

## Verification

Controller and visualization tests cover source-only and result-only navigation, range
validation, fractional bounds, padded spectral extents, result arrival, source
replacement, and tiled scheduling. Framework selector browser tests cover equal-value
identity, source replacement, selector changes, cleanup and React Strict Mode.
