# Browser tests

The browser TypeScript configuration checks Playwright specifications and shared test
helpers. The React and Solid fixture sources are compiled separately by Vite during the
tests, using their respective framework JSX settings. They are excluded from the shared
TypeScript configuration because the two JSX transforms require different settings.

Run `pnpm exec tsc --noEmit -p tests/browser/tsconfig.json` to check the specifications
and helpers.
