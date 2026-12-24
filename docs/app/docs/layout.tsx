import type { ReactNode } from 'react';
import { DocsLayout } from 'fumadocs-ui/layouts/docs';
import { siteNavigation } from '../../lib/site-navigation';
import { source } from '../../lib/source';

export default function GuideLayout({ children }: { children: ReactNode }) {
  return (
    <DocsLayout {...siteNavigation} tree={source.getPageTree()}>
      {children}
    </DocsLayout>
  );
}
