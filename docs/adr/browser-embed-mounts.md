# Browser embed mounts

The browser package exposes independent player, waveform, and spectrogram mounts over the
existing transport and viewer packages. A host app supplies DOM elements, chooses which
tools to mount, and owns its layout. Each mount releases its own DOM and subscriptions.
One session owns the recording, player, and controller shared by those mounts.

The session reads an encoded recording once. The player consumes the original bytes. A
plot requests decoded PCM, and a spectrogram requests worker analysis. Mounting a plot
after opening a recording reuses the loaded bytes. A player with no plots needs neither an
`AudioContext` nor an analysis worker.

The package ships as a workspace module with a stylesheet and uses the existing worker
entry. The [example](../../apps/browser-example/README.md#mount-tools-independently)
builds both the embedding page and the worker assets with Vite.
