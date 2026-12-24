import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { releaseOrder } from './release.mjs';

const pkg = (name, dependencies = {}, extra = {}) => ({
  name: `@spectrals/${name}`,
  dependencies,
  ...extra,
});

test('orders runtime, optional and peer dependencies before their consumers', () => {
  const packages = [
    pkg('ui', { '@spectrals/viewer': 'workspace:*' }),
    pkg('viewer', {}, { peerDependencies: { '@spectrals/core': 'workspace:*' } }),
    pkg('worker', {}, { optionalDependencies: { '@spectrals/core': 'workspace:*' } }),
    pkg('core', {}, { devDependencies: { '@spectrals/ui': 'workspace:*' } }),
  ];
  const names = releaseOrder(packages).map((entry) => entry.name);
  const position = (name) => names.indexOf(`@spectrals/${name}`);
  assert.ok(position('core') < position('viewer'));
  assert.ok(position('viewer') < position('ui'));
  assert.ok(position('core') < position('worker'));
  assert.equal(names.length, packages.length);
});

test('rejects missing release dependencies', () => {
  assert.throws(
    () => releaseOrder([pkg('ui', { '@spectrals/missing': 'workspace:*' })]),
    /missing release dependency/,
  );
  assert.throws(
    () => releaseOrder([pkg('ui', { 'other-local-name': 'workspace:*' })]),
    /missing release dependency/,
  );
});

test('rejects dependency cycles and duplicate package names', () => {
  assert.throws(
    () =>
      releaseOrder([
        pkg('a', { '@spectrals/b': '*' }),
        pkg('b', { '@spectrals/a': '*' }),
      ]),
    /dependency cycle/,
  );
  assert.throws(() => releaseOrder([pkg('a'), pkg('a')]), /Duplicate package name/);
});

test('release checks stop on the first failure', () => {
  const directory = mkdtempSync(join(tmpdir(), 'spectral-release-test-'));
  try {
    const calls = join(directory, 'calls');
    const pnpm = join(directory, 'pnpm');
    writeFileSync(
      pnpm,
      '#!/bin/sh\nprintf "%s\\n" "$1" >> "$RELEASE_TEST_CALLS"\n[ "$1" != knip ]\n',
    );
    chmodSync(pnpm, 0o755);
    const result = spawnSync(process.execPath, ['scripts/release.mjs', 'check'], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${directory}:${process.env.PATH}`,
        RELEASE_TEST_CALLS: calls,
      },
    });
    assert.notEqual(result.status, 0);
    assert.deepEqual(readFileSync(calls, 'utf8').trim().split('\n'), [
      'format:check',
      'lint',
      'build',
      'knip',
    ]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('publishing rejects a dirty working tree before running any release commands', () => {
  const directory = mkdtempSync(join(tmpdir(), 'spectral-release-test-'));
  try {
    const git = join(directory, 'git');
    writeFileSync(git, '#!/bin/sh\nprintf " M file\\n"\n');
    chmodSync(git, 0o755);
    const result = spawnSync(process.execPath, ['scripts/release.mjs', 'publish'], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${directory}:${process.env.PATH}` },
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /clean the working tree/);
    assert.doesNotMatch(result.stdout, /pnpm|Publishing/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('npm preview runs only publish dry runs for the release packages', () => {
  const directory = mkdtempSync(join(tmpdir(), 'spectral-release-test-'));
  try {
    const calls = join(directory, 'calls');
    const pnpm = join(directory, 'pnpm');
    writeFileSync(pnpm, '#!/bin/sh\nprintf "%s\\n" "$*" >> "$RELEASE_TEST_CALLS"\n');
    chmodSync(pnpm, 0o755);
    const result = spawnSync(process.execPath, ['scripts/release.mjs', 'npm-preview'], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${directory}:${process.env.PATH}`,
        RELEASE_TEST_CALLS: calls,
      },
    });
    assert.equal(result.status, 0, result.stderr);
    const recorded = readFileSync(calls, 'utf8').trim().split('\n');
    const packages = readdirSync(new URL('../packages/', import.meta.url), {
      withFileTypes: true,
    }).filter((entry) => entry.isDirectory());
    assert.equal(recorded.length, packages.length);
    assert.ok(recorded.every((call) => call === 'publish --dry-run --access public'));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a failed publish stops before later packages and reports completed uploads', () => {
  const directory = mkdtempSync(join(tmpdir(), 'spectral-release-test-'));
  try {
    const calls = join(directory, 'calls');
    const git = join(directory, 'git');
    const pnpm = join(directory, 'pnpm');
    writeFileSync(git, '#!/bin/sh\nexit 0\n');
    writeFileSync(
      pnpm,
      `#!${process.execPath}
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const args = process.argv.slice(2);
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
if (args[0] === 'pack') {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'spectral-mock-pack-'));
  try {
    fs.mkdirSync(path.join(temporary, 'package'));
    fs.writeFileSync(path.join(temporary, 'package/package.json'), JSON.stringify(pkg));
    const destination = args[args.indexOf('--pack-destination') + 1];
    const filename = pkg.name.slice(1).replace('/', '-') + '-' + pkg.version + '.tgz';
    execFileSync('tar', ['-czf', path.join(destination, filename), '-C', temporary, 'package']);
  } finally { fs.rmSync(temporary, { recursive: true, force: true }); }
} else if (args[0] === 'publish') {
  const dry = args.includes('--dry-run');
  fs.appendFileSync(process.env.RELEASE_TEST_CALLS, (dry ? 'dry ' : 'publish ') + pkg.name + '\\n');
  if (!dry && pkg.name === '@spectrals/audio-file') process.exit(1);
}
`,
    );
    chmodSync(git, 0o755);
    chmodSync(pnpm, 0o755);
    const result = spawnSync(process.execPath, ['scripts/release.mjs', 'publish'], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${directory}:${process.env.PATH}`,
        RELEASE_TEST_CALLS: calls,
      },
    });
    assert.notEqual(result.status, 0);
    const recorded = readFileSync(calls, 'utf8').trim().split('\n');
    const dryRuns = recorded.filter((call) => call.startsWith('dry '));
    const publishes = recorded.filter((call) => call.startsWith('publish '));
    const packageCount = readdirSync(new URL('../packages/', import.meta.url), {
      withFileTypes: true,
    }).filter((entry) => entry.isDirectory()).length;
    assert.equal(dryRuns.length, packageCount);
    assert.equal(publishes.at(-1), 'publish @spectrals/audio-file');
    assert.ok(recorded.indexOf(publishes[0]) >= dryRuns.length);
    assert.match(result.stderr, /Publish stopped at @spectrals\/audio-file/);
    assert.match(result.stderr, /Completed: @spectrals\/annotations, @spectrals\/core/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
