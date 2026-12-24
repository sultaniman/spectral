'use client';

import { RootProvider } from 'fumadocs-ui/provider/next';
import type { ReactNode } from 'react';
import { DocsSearchDialog } from './docs-search-dialog';

export function DocsProvider({ children }: { children: ReactNode }) {
  return (
    <RootProvider
      theme={{ defaultTheme: 'dark' }}
      search={{ SearchDialog: DocsSearchDialog }}
    >
      {children}
    </RootProvider>
  );
}
