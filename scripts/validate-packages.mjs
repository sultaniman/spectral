/** Validate packed libraries in isolated consumer projects. Run after pnpm build. */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const solidRequire = createRequire(join(root, 'packages/solid/package.json'));
const { build } = await import(solidRequire.resolve('vite'));
const { chromium } = require('@playwright/test');

function run(command, args, cwd = root) {
  return execFileSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function manifest(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function targets(value) {
  if (typeof value === 'string') return [value];
  return Object.values(value).flatMap(targets);
}

function packPackages(packages, temporary) {
  const tarballs = join(temporary, 'tarballs');
  mkdirSync(tarballs);
  const packed = new Map();

  for (const pkg of packages) {
    run('pnpm', ['pack', '--pack-destination', tarballs], pkg.directory);
    const tarball = join(
      tarballs,
      `${pkg.name.replace('@', '').replace('/', '-')}-${pkg.version}.tgz`,
    );
    const unpacked = join(temporary, 'unpacked', pkg.name.split('/').at(-1));
    mkdirSync(unpacked, { recursive: true });
    run('tar', ['-xzf', tarball, '-C', unpacked]);
    const content = join(unpacked, 'package');
    const published = manifest(join(content, 'package.json'));
    if (
      published.license !== 'MIT' ||
      !existsSync(join(content, 'LICENSE')) ||
      readFileSync(join(content, 'LICENSE'), 'utf8') !==
        readFileSync(join(root, 'LICENSE'), 'utf8')
    ) {
      throw new Error(`${pkg.name}: packed MIT license is missing or incorrect`);
    }

    for (const target of targets(published.exports)) {
      if (!target.startsWith('./') || !existsSync(join(content, target))) {
        throw new Error(`${pkg.name}: missing export target ${target}`);
      }
    }

    for (const [name, version] of Object.entries({
      ...published.dependencies,
      ...published.peerDependencies,
      ...published.optionalDependencies,
    })) {
      if (/^(workspace|catalog):/.test(version)) {
        throw new Error(`${pkg.name}: unresolved dependency ${name}@${version}`);
      }

      const workspace = packages.find((candidate) => candidate.name === name);
      if (workspace && version !== workspace.version) {
        throw new Error(`${pkg.name}: unexpected packed version ${name}@${version}`);
      }
    }

    packed.set(pkg.name, tarball);
  }

  console.log(`Packed and checked exports for ${packages.length} packages.`);
  return packed;
}

async function checkWorker(consumer) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route('http://spectral.test/**', (route) => {
      const pathname = new URL(route.request().url()).pathname;
      const file = pathname === '/' ? 'index.html' : pathname.slice(1);
      return route.fulfill({ path: join(consumer, 'dist', file) });
    });
    await page.goto('http://spectral.test/');
    await page.waitForFunction(() => typeof window.runWorkerCheck === 'function');
    const value = await page.evaluate(() => window.runWorkerCheck());
    if (value !== 0.5) throw new Error(`Unexpected worker result: ${value}`);
  } finally {
    await browser.close();
  }
}

async function checkConsumer(pkg, packed, temporary, store) {
  const consumer = join(temporary, 'consumers', pkg.name.split('/').at(-1));
  mkdirSync(consumer, { recursive: true });
  const dependencies = { [pkg.name]: `file:${packed.get(pkg.name)}` };
  if (pkg.name === '@spectrals/react') {
    const reactRequire = createRequire(join(root, 'packages/react/package.json'));
    dependencies['@types/react'] = manifest(
      reactRequire.resolve('@types/react/package.json'),
    ).version;
  }

  const overrides = [...packed]
    .map(([name, path]) => `  ${JSON.stringify(name)}: ${JSON.stringify(`file:${path}`)}`)
    .join('\n');
  writeFileSync(
    join(consumer, 'package.json'),
    JSON.stringify({
      private: true,
      type: 'module',
      packageManager: manifest(join(root, 'package.json')).packageManager,
      dependencies,
    }),
  );
  writeFileSync(
    join(consumer, 'pnpm-workspace.yaml'),
    `packages: []\noverrides:\n${overrides}\n`,
  );
  run(
    'pnpm',
    ['install', '--ignore-scripts', '--no-frozen-lockfile', '--store-dir', store],
    consumer,
  );

  writeFileSync(
    join(consumer, 'check.ts'),
    `import * as library from ${JSON.stringify(pkg.name)};\nvoid library;\n`,
  );
  run(
    process.execPath,
    [
      require.resolve('typescript/bin/tsc'),
      '--ignoreConfig',
      '--noEmit',
      '--strict',
      '--skipLibCheck',
      'false',
      '--module',
      'esnext',
      '--moduleResolution',
      'bundler',
      '--target',
      'es2022',
      'check.ts',
    ],
    consumer,
  );

  if (pkg.name === '@spectrals/core') {
    run(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `const { stft } = await import('@spectrals/core');
         const result = stft(
           { channels: [new Float32Array(8)], frameCount: 8, sampleRate: 8, sampleUnit: null, precision: 'float32' },
           { fftSize: 4, windowLength: 4, hopSize: 4, window: 'rectangular', precision: 'float64' },
         );
         if (result.shape.binCount !== 3 || result.channels.length !== 1) throw new Error('Unexpected STFT result');`,
      ],
      consumer,
    );
  }

  const css = Object.keys(pkg.exports).filter((entry) => entry.endsWith('.css'));
  const imports = [
    `import * as library from ${JSON.stringify(pkg.name)};`,
    'window.spectralLibrary = library;',
    ...css.map((entry) => `import ${JSON.stringify(pkg.name + entry.slice(1))};`),
  ];
  if (pkg.name === '@spectrals/workers') {
    imports.push(`window.runWorkerCheck = async () => {
      const analyzer = library.createWorkerAnalyzer();
      try {
        const result = await analyzer.analyze({ precision: 'float32', sampleRate: 8000, sampleUnit: 'V', frameCount: 16, channels: [new Float32Array(16).fill(0.5)] }, { output: 'waveform-envelope', waveform: { bucketCount: 4 } });
        return result.channels[0].max[0];
      } finally { analyzer.dispose(); }
    };`);
  }

  writeFileSync(join(consumer, 'main.js'), imports.join('\n'));
  writeFileSync(
    join(consumer, 'index.html'),
    '<!doctype html><script type="module" src="/main.js"></script>',
  );
  await build({
    configFile: false,
    root: consumer,
    logLevel: 'error',
    build: { outDir: 'dist' },
  });

  if (pkg.name === '@spectrals/workers') await checkWorker(consumer);
  console.log(
    `Validated ${pkg.name}: isolated types and browser bundle${pkg.name === '@spectrals/workers' ? ', including worker execution' : ''}.`,
  );
}

const packages = readdirSync(join(root, 'packages'), { withFileTypes: true })
  .filter(
    (entry) =>
      entry.isDirectory() &&
      existsSync(join(root, 'packages', entry.name, 'package.json')),
  )
  .map((entry) => {
    const directory = join(root, 'packages', entry.name);
    return { directory, ...manifest(join(directory, 'package.json')) };
  });
const selected = process.argv[2];
if (
  process.argv.length > 3 ||
  (selected && !packages.some((pkg) => pkg.name === selected))
) {
  throw new Error('Usage: pnpm validation:packages [package-name]');
}

const temporary = mkdtempSync(join(tmpdir(), 'spectral-packages-'));
try {
  const packed = packPackages(packages, temporary);
  const store = run('pnpm', ['store', 'path']).trim();
  for (const pkg of packages.filter((pkg) => !selected || pkg.name === selected)) {
    await checkConsumer(pkg, packed, temporary, store);
  }
} catch (error) {
  if (error.stdout) process.stderr.write(error.stdout);
  if (error.stderr) process.stderr.write(error.stderr);
  throw error;
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
