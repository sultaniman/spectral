/** Verify framework viewer option forwarding and cleanup without unnecessary remounts. */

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
          name: 'plot-fixture-dependencies',
          enforce: 'pre',
          async resolveId(id, _importer, options) {
            if (id === '@spectrals/viewer') return '\0plot-viewer-stub';
            if (/^(react|react-dom)(\/|$)/.test(id))
              return this.resolve(id, reactApp, { ...options, skipSelf: true });
            if (/^(solid-js|@solidjs\/web)(\/|$)/.test(id))
              return this.resolve(id, solidApp, { ...options, skipSelf: true });
          },
          load(id) {
            if (id === '\0plot-viewer-stub')
              return `
            export const state = { mounts: 0, unmounts: 0, options: {} };
            const mount = (host, controller, options) => {
              state.mounts++; state.options = options;
              const node = document.createElement('div'); node.dataset.fixture = ''; host.append(node);
              const dispose = () => { state.unmounts++; node.remove(); };
              dispose.setOptions = options => { state.options = options; };
              return dispose;
            };
            export const mountWaveform = mount; export const mountSpectrogram = mount;
          `;
          },
        } satisfies FixturePlugin,
        ...(framework === 'solid'
          ? [
              solidFixturePlugin({
                include:
                  /(packages\/solid\/src|tests\/browser\/plot-foundations-fixtures)\/.*\.tsx$/,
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
            new URL(`./plot-foundations-fixtures/${framework}.tsx`, import.meta.url),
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
      throw new Error(`Missing ${framework} fixture`);
    bundles.set(framework, entry.code);
  }
});

for (const framework of ['react', 'solid']) {
  test(`${framework} updates local display and callbacks without remounting`, async ({
    page,
  }) => {
    const origin = `http://plot-${framework}.test`;
    await page.route(`${origin}/**`, (route) =>
      route.fulfill(
        new URL(route.request().url()).pathname === '/fixture.js'
          ? { contentType: 'text/javascript', body: bundles.get(framework) }
          : { contentType: 'text/html', body: '<!doctype html><html></html>' },
      ),
    );
    await page.goto(origin);
    const result = await page.evaluate(async () => {
      const fixturePath = '/fixture.js';
      const fixture = (await import(fixturePath)) as {
        run(): { mounts: number; after: number };
      };
      return fixture.run();
    });
    expect(result.mounts).toBeGreaterThan(0);
    expect(result.after).toBe(result.mounts);
    expect(result).toMatchObject({
      sameNode: true,
      channel: 1,
      callback: true,
      cleaned: true,
    });
  });
}
