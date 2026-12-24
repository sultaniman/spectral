import { basename, dirname, posix } from 'node:path';
import { defineConfig } from 'fumadocs-mdx/config';

interface MarkdownNode {
  type: string;
  depth?: number;
  url?: string;
  children?: MarkdownNode[];
}

const exampleSources: Readonly<Record<string, string>> = {
  'benchmarks.mdx': 'apps/benchmarks/README.md',
  'browser-example.mdx': 'apps/browser-example/README.md',
};

const guideSources: Readonly<Record<string, string>> = {
  'browser.mdx': 'docs/integration.md',
  'react.mdx': 'docs/react-integration.md',
  'solid.mdx': 'docs/solid-integration.md',
};

const localRoutes: Readonly<Record<string, string>> = {
  'apps/benchmarks/README.md': '/docs/reference/benchmarks/',
  'apps/browser-example/README.md': '/docs/reference/browser-example/',
  'docs/content/installation.mdx': '/docs/installation/',
  'docs/integration.md': '/docs/browser/',
  'docs/react-integration.md': '/docs/react/',
  'docs/solid-integration.md': '/docs/solid/',
  'packages/core/examples/headless.ts': '/docs/reference/core/#headless-example',
};

function resolveLink(url: string, source: string): string {
  if (/^(?:[a-z][a-z\d+.-]*:|[/#])/i.test(url)) return url;

  const [target, fragment] = url.split('#');
  const path = posix.join(posix.dirname(source), target);
  const anchor = fragment ? `#${fragment}` : '';
  const packageReadme = /^packages\/([^/]+)\/README\.md$/.exec(path);

  if (packageReadme) return `/docs/reference/${packageReadme[1]}/${anchor}`;
  if (path === 'apps/README.md' && fragment === 'long-recordings')
    return '/docs/browser/#open-a-file-or-url';
  if (localRoutes[path]) return localRoutes[path] + anchor;

  const view = target.endsWith('/') ? 'tree' : 'blob';
  return `https://github.com/sultaniman/spectral/${view}/main/${path}${anchor}`;
}

function updateIncludedContent(node: MarkdownNode, source: string) {
  if ((node.type === 'link' || node.type === 'definition') && node.url)
    node.url = resolveLink(node.url, source);

  if (node.children) {
    // The Fumadocs page title replaces the included README's top-level heading.
    node.children = node.children.filter(
      (child) => child.type !== 'heading' || child.depth !== 1,
    );
    for (const child of node.children) updateIncludedContent(child, source);
  }
}

function remarkIncludedPackageLinks() {
  return (tree: MarkdownNode, file: { path?: string }) => {
    if (!file.path) return;

    const name = basename(file.path);
    const isPackageReference =
      basename(dirname(file.path)) === 'reference' && name !== 'index.mdx';
    const source = isPackageReference
      ? (exampleSources[name] ?? `packages/${name.replace(/\.mdx$/, '')}/README.md`)
      : guideSources[name];

    if (source) updateIncludedContent(tree, source);
  };
}

export default defineConfig({
  mdxOptions: { remarkPlugins: [remarkIncludedPackageLinks] },
});
