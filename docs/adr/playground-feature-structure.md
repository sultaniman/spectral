# Feature structure for the React and Solid playgrounds

The [React](react-playground-file-routes.md) and [Solid](solid-playground-file-routes.md)
playgrounds use matching routes. Each app keeps route entry points in `src/routes` and
organizes the code those routes mount by feature.

| Directory      | Responsibility                                                     |
| -------------- | ------------------------------------------------------------------ |
| `src/analysis` | Analysis and annotations pages, timeline plots, and inspector      |
| `src/player`   | Standalone player pages, plot controls, and reusable transport UI  |
| `src/studio`   | Persistent navigation, theme, recording actions, and status UI     |
| `apps/shared`  | Framework-independent sessions, recording actions, and view values |

Analysis and annotation routes create an analysis session that owns their controller,
player, source session, annotation workspace, and plot anchor registry. The standalone
routes use a player session with the source mode appropriate to the plot. Each route loads
its sample and disposes its session at the points defined by its framework's lifecycle.
The studio shell keeps the active route's header registration.

Use the shared recording actions for sample, file, and URL replacements. The analysis
session supplies the annotation discard checks and each framework binds them to its route
blocker. Keep components and subscriptions in their framework app. Shared plot defaults
and readout formatting belong in the private playground workspace.
