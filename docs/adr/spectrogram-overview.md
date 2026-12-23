# Spectrogram overview for zoomed-out views

## Context

The [viewport-driven tile cache](viewport-driven-tile-cache.md) bounds full-resolution analysis results. A viewport spanning more tiles than its cache can retain previously displayed only a subset of the requested time range. This left most of long recordings transparent when fitting their full duration.

## Decision

Tiled analysis providers may implement `loadOverview`. When the visible frame range exceeds the full-resolution tile budget, the controller requests one independently bounded, whole-source overview from the provider. The default overview has at most 2,048 time buckets and 16 MiB of retained value buffers. The bucket size is an integer number of original analysis frames.

The worker provider streams the original scalar analysis in bounded chunks and computes the maximum value per channel, frequency bin, and time bucket. It retains the original transform settings, precision, quantity, frequency coordinates, and decibel reference. The peak reduction preserves narrow transients that might otherwise disappear when sampling a wide view. The complete overview is cached for the current source and plan. An obsolete in-flight overview request can be cancelled when returning to detail or replacing the source.

The playgrounds enable `overview.prefetch` for tiled recordings. The controller starts one independently bounded overview job alongside the detail tile queue, keeps it running through viewport changes, and publishes it as soon as it is complete. Detail tiles remain visible while both jobs progress. The combined analysis status becomes ready once the overview and current detail tiles are available. This makes the overview available for rapid zooming and for missing detail tiles as soon as the reduction finishes. Background overview failure leaves detail analysis available, and a wide view may retry the overview.

Wheel-enabled viewers render the available overview consistently during rapid viewport changes, then restore detail after 100 ms of inactivity. This avoids switching repeatedly between peak-reduced and full-resolution tiles during navigation.

`TiledSpectrogramModel.overview` exposes the reduced-resolution buffers and their frame stride. `displayValueAt` samples the overview consistently when the requested view exceeds the tile budget. At detail zoom it uses loaded full-resolution values, with overview values available as a visual fallback while missing tiles load. `valueAt` and `query` continue to expose exact, loaded analysis cells. Canvas2D uses the display accessor when present.

The controller's snapshot reports whether overview rendering is active and its retained byte count. Both playgrounds open recordings at their full source-relative time domain and existing frequency bounds, using the overview for wide views. Their **Fit view** action returns to that domain, and their readouts identify overview mode. Providers without an overview capability retain the original limited-view behavior.

## Verification

Compare overview peaks against batch results, verify the difference between exact and reduced-resolution access, enforce byte and bucket bounds, and cancel obsolete work. Browser tests fit a large recording, verify that every time column has visible data, and return to detailed zoom while retaining the overview for later reuse.

The [worker-side reduction decision](worker-reductions.md) documents how overview aggregation now runs within a single dedicated worker job.
