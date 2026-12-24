/** Prepare and publish Spectral packages in runtime dependency order. */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function releaseOrder(packages) {
  const byName = new Map(packages.map((pkg) => [pkg.name, pkg]));
  if (byName.size !== packages.length) throw new Error('Duplicate package name');

  const visited = new Set();
  const visiting = new Set();
  const ordered = [];

  function visit(pkg) {
    if (visited.has(pkg.name)) return;
    if (visiting.has(pkg.name))
      throw new Error(`Release dependency cycle at ${pkg.name}`);
    visiting.add(pkg.name);

    const dependencies = {
      ...pkg.dependencies,
      ...pkg.optionalDependencies,
      ...pkg.peerDependencies,
    };
    for (const [name, specifier] of Object.entries(dependencies).sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      const dependency = byName.get(name);
      if (!dependency) {
        if (name.startsWith('@spectrals/') || specifier.startsWith('workspace:')) {
          throw new Error(`${pkg.name}: missing release dependency ${name}`);
        }

        continue;
      }

      visit(dependency);
    }

    visiting.delete(pkg.name);
    visited.add(pkg.name);
    ordered.push(pkg);
  }

  for (const pkg of [...packages].sort((a, b) => a.name.localeCompare(b.name))) {
    visit(pkg);
  }

  return ordered;
}

function loadPackages() {
  const directory = join(root, 'packages');
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const path = join(directory, entry.name);
      const manifest = join(path, 'package.json');
      if (!existsSync(manifest)) throw new Error(`${manifest}: missing package manifest`);
      const pkg = JSON.parse(readFileSync(manifest, 'utf8'));
      if (!pkg.name?.startsWith('@spectrals/') || pkg.private || !pkg.version) {
        throw new Error(`${manifest}: expected a public, versioned @spectrals package`);
      }

      return { ...pkg, directory: path };
    });
}

function run(command, args, cwd = root) {
  execFileSync(command, args, { cwd, stdio: 'inherit' });
}

function check() {
  for (const script of [
    'format:check',
    'lint',
    'build',
    'knip',
    'test:release',
    'test',
    'typecheck',
    'validation:packages',
    'test:browser',
  ]) {
    console.log(`\n==> pnpm ${script}`);
    run('pnpm', [script]);
  }

  console.log('\n==> pnpm audit --prod');
  run('pnpm', ['audit', '--prod']);
}

function preview(packages) {
  const temporary = mkdtempSync(join(tmpdir(), 'spectral-release-'));
  try {
    for (const pkg of packages) {
      console.log(`\n==> ${pkg.name}@${pkg.version}`);
      execFileSync('pnpm', ['pack', '--pack-destination', temporary], {
        cwd: pkg.directory,
        stdio: ['ignore', 'pipe', 'inherit'],
      });
      const tarball = join(
        temporary,
        `${pkg.name.replace('@', '').replace('/', '-')}-${pkg.version}.tgz`,
      );
      const packed = JSON.parse(
        execFileSync('tar', ['-xOzf', tarball, 'package/package.json'], {
          encoding: 'utf8',
        }),
      );
      run('tar', ['-tzf', tarball]);
      console.log(
        'Packed dependencies:',
        JSON.stringify(packed.dependencies ?? {}, null, 2),
      );
      console.log(
        'Packed optional dependencies:',
        JSON.stringify(packed.optionalDependencies ?? {}, null, 2),
      );
      console.log(
        'Packed peer dependencies:',
        JSON.stringify(packed.peerDependencies ?? {}, null, 2),
      );
    }
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

function npmPreview(packages) {
  for (const pkg of packages) {
    console.log(`\n==> npm dry run: ${pkg.name}@${pkg.version}`);
    run('pnpm', ['publish', '--dry-run', '--access', 'public'], pkg.directory);
  }
}

function dryRun(packages) {
  check();
  preview(packages);
  npmPreview(packages);
}

function publish(packages) {
  const status = execFileSync('git', ['status', '--porcelain'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (status.trim())
    throw new Error('Commit or clean the working tree before publishing');

  console.log('\n==> pnpm build');
  run('pnpm', ['build']);

  const completed = [];
  for (const pkg of packages) {
    console.log(`\n==> Publishing ${pkg.name}@${pkg.version}`);
    try {
      run('pnpm', ['publish', '--access', 'public'], pkg.directory);
      completed.push(pkg.name);
    } catch (error) {
      console.error(
        `Publish stopped at ${pkg.name}. Completed: ${completed.join(', ') || 'none'}.`,
      );
      console.error(
        'Check npm for accepted versions before continuing; see the development guide.',
      );
      throw error;
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const command = process.argv[2];
  if (
    process.argv.length !== 3 ||
    !['order', 'check', 'preview', 'npm-preview', 'dry-run', 'publish'].includes(command)
  ) {
    throw new Error(
      'Usage: node scripts/release.mjs <order|check|preview|npm-preview|dry-run|publish>',
    );
  }

  const packages = releaseOrder(loadPackages());
  if (packages.length === 0) throw new Error('No packages found');
  if (command === 'order') {
    packages.forEach((pkg, index) =>
      console.log(`${index + 1}. ${pkg.name}@${pkg.version}`),
    );
  } else if (command === 'check') {
    check();
  } else if (command === 'preview') {
    preview(packages);
  } else if (command === 'npm-preview') {
    npmPreview(packages);
  } else if (command === 'dry-run') {
    dryRun(packages);
  } else {
    publish(packages);
  }
}
