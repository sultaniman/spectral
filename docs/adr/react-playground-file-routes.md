# File-based routing in the React playground

Use TanStack Router in the React playground. The routes match the Solid playground:
analysis at `/`, standalone waveform playback at `/player`, standalone spectrogram
playback at `/spectrogram`, and the annotated sample at `/annotations`. The root route
owns the shared header, theme, navigation, and unknown-path fallback. The React library
exposes components that apps can mount in any router.

Each page creates its controller, player, and source session on mount and disposes them
when it leaves. The active page supplies the header's recording and file actions. The
analysis and annotations pages prompt before discarding unsaved edits on navigation.

Track the generated route tree alongside the route files so type checking can run in a
fresh checkout. Store route components under `src/routes` and shared UI beside that
directory. [TanStack route tree guidance](https://tanstack.com/router/latest/docs/faq)
