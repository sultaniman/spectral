/** Verify framework selectors and resource hooks against source-built React and Solid browser fixtures. */

import {
  buildFixture,
  solidFixturePlugin,
  type FixturePlugin,
} from './fixtures/build-tools.js';
import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const workspace = fileURLToPath(new URL('../..', import.meta.url));
const reactApp = fileURLToPath(
  new URL('../../apps/react-playground/package.json', import.meta.url),
);
const solidApp = fileURLToPath(
  new URL('../../apps/solid-playground/package.json', import.meta.url),
);
const bundles = new Map<string, string>();

test.beforeAll(async () => {
  for (const framework of ['react', 'solid']) {
    const result = await buildFixture({
      configFile: false,
      root: workspace,
      logLevel: 'silent',
      define: { 'process.env.NODE_ENV': JSON.stringify('development') },
      plugins: [
        {
          name: 'selector-test-dependencies',
          async resolveId(id, _importer, options) {
            if (id === '@spectrals/viewer') return '\0selector-viewer-stub';
            if (/^(react|react-dom)(\/|$)/.test(id))
              return this.resolve(id, reactApp, { ...options, skipSelf: true });
            if (/^(solid-js|@solidjs\/web)(\/|$)/.test(id))
              return this.resolve(id, solidApp, { ...options, skipSelf: true });
          },
          load(id) {
            if (id === '\0selector-viewer-stub') {
              return 'export const mountSpectrogram = () => {}; export const mountWaveform = () => {};';
            }
          },
        } satisfies FixturePlugin,
        ...(framework === 'solid'
          ? [
              solidFixturePlugin({
                include: /packages\/solid\/src\/.*\.tsx$/,
                refresh: false,
              }),
            ]
          : []),
      ],
      build: {
        write: false,
        minify: false,
        rollupOptions: {
          input: fileURLToPath(
            new URL(`./selector-fixtures/${framework}.ts`, import.meta.url),
          ),
          preserveEntrySignatures: 'strict',
          output: { format: 'es' },
        },
      },
    });
    const output = Array.isArray(result) ? result[0].output : result.output;
    const entry = output.find((item) => item.type === 'chunk' && item.isEntry);
    if (
      !entry ||
      entry.type !== 'chunk' ||
      !('code' in entry) ||
      typeof entry.code !== 'string'
    )
      throw new Error(`Missing ${framework} selector fixture`);
    bundles.set(framework, entry.code);
  }
});

for (const framework of ['react', 'solid']) {
  test(`${framework} resource bindings borrow owners and clean up`, async ({ page }) => {
    const origin = `http://resources-${framework}.test`;
    await page.route(`${origin}/**`, async (route) => {
      if (new URL(route.request().url()).pathname === '/fixture.js') {
        await route.fulfill({
          contentType: 'text/javascript',
          body: bundles.get(framework),
        });
      } else {
        await route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><html></html>',
        });
      }
    });
    await page.goto(origin);
    const result = await page.evaluate(async () => {
      const fixturePath = '/fixture.js';
      const fixture = (await import(fixturePath)) as { runResources(): unknown };
      return fixture.runResources();
    });
    expect(result).toEqual({
      stable: true,
      waveformCancelled: true,
      switched: true,
      cleaned: true,
    });
  });

  test(`${framework} selectors preserve identity and clean up on replacement and unmount`, async ({
    page,
  }) => {
    const origin = `http://selector-${framework}.test`;
    await page.route(`${origin}/**`, async (route) => {
      if (new URL(route.request().url()).pathname === '/fixture.js') {
        await route.fulfill({
          contentType: 'text/javascript',
          body: bundles.get(framework),
        });
      } else {
        await route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><html></html>',
        });
      }
    });
    await page.goto(origin);
    const result = await page.evaluate(async () => {
      const fixturePath = '/fixture.js';
      const fixture = (await import(fixturePath)) as { run(): unknown };
      return fixture.run();
    });
    expect(result).toEqual({
      unchanged: true,
      changed: true,
      switched: true,
      retained: true,
      selectorChanged: true,
      cleaned: true,
    });
  });
}
