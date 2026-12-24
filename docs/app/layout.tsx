import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { DocsProvider } from '../components/docs-provider';
import './global.css';

export const metadata: Metadata = {
  title: { default: 'Spectral', template: '%s | Spectral' },
  description: 'Build browser audio tools with Spectral.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="flex min-h-screen flex-col antialiased">
        <DocsProvider>{children}</DocsProvider>
      </body>
    </html>
  );
}
