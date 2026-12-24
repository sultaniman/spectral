'use client';

import { RootProvider } from 'fumadocs-ui/provider/next';
import type { ReactNode } from 'react';
import { preload } from 'react-dom';
import { DocsSearchDialog } from './docs-search-dialog';

export function DocsProvider({ children }: { children: ReactNode }) {
  preload('/fonts/SourceSans3-Upright.woff2', {
    as: 'font',
    type: 'font/woff2',
    crossOrigin: 'anonymous',
  });
  preload('/fonts/OpenMono-Regular.woff2', {
    as: 'font',
    type: 'font/woff2',
    crossOrigin: 'anonymous',
  });

  return (
    <RootProvider
      theme={{ defaultTheme: 'dark' }}
      search={{ SearchDialog: DocsSearchDialog }}
    >
      {children}
    </RootProvider>
  );
}
