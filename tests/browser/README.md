# Browser tests

From the repository root:

```sh
pnpm build
pnpm exec playwright install --only-shell chromium
pnpm test:browser
pnpm exec tsc --noEmit -p tests/browser/tsconfig.json
```

The TypeScript command covers specs and their helpers. Vite compiles React and Solid
fixtures during the tests with separate JSX settings.
