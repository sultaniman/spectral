# Spectral documentation

From the repository root, use Node.js 24 and run:

```sh
pnpm install --frozen-lockfile
pnpm --filter '@spectral/docs^...' --if-present build
pnpm --filter @spectral/docs dev
```

The dev command prints the site address. Edit the published pages in
[`content/`](content/). The React and Solid pages include their examples from
[`react-integration.md`](react-integration.md) and
[`solid-integration.md`](solid-integration.md). The package READMEs provide API reference.

To build the static site after building the workspace dependencies, run
`pnpm --filter @spectral/docs build`. Serve `docs/out/` at the root of a static host over
HTTPS. To preview that exact output locally, run
`python3 -m http.server 3000 --directory docs/out` and open
[localhost:3000](http://localhost:3000/).
