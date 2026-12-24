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
        PATH: directory,
        RELEASE_TEST_CALLS: calls,
      },
    });
    assert.notEqual(result.status, 0);
    assert.equal(readFileSync(calls, 'utf8').trim().split('\n').at(-1), 'knip');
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
      // Only the fake git is available, even if the dirty-tree guard regresses.
      env: { ...process.env, PATH: directory },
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
        PATH: directory,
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
const args = process.argv.slice(2);
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const command = args.join(' ');
fs.appendFileSync(process.env.RELEASE_TEST_CALLS, command + ' ' + pkg.name + '\\n');
if (args[0] === 'publish' && pkg.name === '@spectrals/audio-file') process.exit(1);
`,
    );
    chmodSync(git, 0o755);
    chmodSync(pnpm, 0o755);
    const result = spawnSync(process.execPath, ['scripts/release.mjs', 'publish'], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: directory,
        RELEASE_TEST_CALLS: calls,
      },
    });
    assert.notEqual(result.status, 0);
    const [build, ...attempts] = readFileSync(calls, 'utf8').trim().split('\n');
    assert.equal(build, 'build spectral');
    assert.equal(attempts.pop(), 'publish --access public @spectrals/audio-file');
    const completed = attempts.map((attempt) => {
      assert.match(attempt, /^publish --access public @spectrals\/\S+$/);
      return attempt.split(' ').at(-1);
    });
    assert.ok(completed.includes('@spectrals/core'));
    assert.match(result.stderr, /Publish stopped at @spectrals\/audio-file/);
    assert.ok(result.stderr.includes(`Completed: ${completed.join(', ')}.`));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
