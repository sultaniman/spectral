import { expect, test } from '@playwright/test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const workspace = fileURLToPath(new URL('../..', import.meta.url));
const reactApp = fileURLToPath(new URL('../../apps/react-playground/package.json', import.meta.url));
const solidApp = fileURLToPath(new URL('../../apps/solid-playground/package.json', import.meta.url));
const reactRequire = createRequire(reactApp);
const solidRequire = createRequire(solidApp);
const { build } = await import(solidRequire.resolve('vite'));
const solid = (await import(solidRequire.resolve('vite-plugin-solid'))).default;
const bundles = new Map<string, string>();

test.beforeAll(async () => {
  for (const framework of ['react', 'solid']) {
    const result = await build({
      configFile: false,
      root: workspace,
      logLevel: 'silent',
      define: { 'process.env.NODE_ENV': JSON.stringify('development') },
      plugins: [
        {
          name: 'selector-test-dependencies',
          async resolveId(id, _importer, options) {
            if (id === '@spectral/viewer') return '\0selector-viewer-stub';
            if (/^(react|react-dom)(\/|$)/.test(id)) return this.resolve(id, reactApp, { ...options, skipSelf: true });
            if (/^solid-js(\/|$)/.test(id)) return this.resolve(id, solidApp, { ...options, skipSelf: true });
          },
          load(id) {
            if (id === '\0selector-viewer-stub') {
              return 'export const mountSpectrogram = () => {}; export const mountWaveform = () => {};';
            }
          },
        },
        ...(framework === 'solid' ? [solid({ include: /packages\/solid\/src\/.*\.tsx$/, hot: false })] : []),
      ],
      build: {
        write: false,
        minify: false,
        rollupOptions: {
          input: fileURLToPath(new URL(`./selector-fixtures/${framework}.ts`, import.meta.url)),
          preserveEntrySignatures: 'strict',
          output: { format: 'es' },
        },
      },
    });
    const output = Array.isArray(result) ? result[0].output : result.output;
    const entry = output.find((item) => item.type === 'chunk' && item.isEntry);
    if (!entry || entry.type !== 'chunk') throw new Error(`Missing ${framework} selector fixture`);
    bundles.set(framework, entry.code);
  }
});

for (const framework of ['react', 'solid']) {
  test(`${framework} selectors preserve identity and clean up on replacement and unmount`, async ({ page }) => {
    const origin = `http://selector-${framework}.test`;
    await page.route(`${origin}/**`, async (route) => {
      if (new URL(route.request().url()).pathname === '/fixture.js') {
        await route.fulfill({ contentType: 'text/javascript', body: bundles.get(framework) });
      } else {
        await route.fulfill({ contentType: 'text/html', body: '<!doctype html><html></html>' });
      }
    });
    await page.goto(origin);
    const result = await page.evaluate(async () => {
      const fixture = await import('/fixture.js');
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
