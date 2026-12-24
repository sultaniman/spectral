# Browser tests

From the repository root:

```sh
pnpm build
pnpm exec playwright install --only-shell chromium
pnpm test:browser
pnpm exec tsc --noEmit -p tests/browser/tsconfig.json
```

The TypeScript command checks browser specs and their helpers. To run one workflow, pass
its spec path, for example `pnpm test:browser tests/browser/browser-embed.spec.ts`.
