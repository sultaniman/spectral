import type { Metadata } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { DocsProvider } from '../components/docs-provider';
import './global.css';

const openMono = localFont({
  src: './fonts/OpenMono-Regular.woff2',
  variable: '--font-open-mono',
  weight: '400',
  display: 'swap',
  adjustFontFallback: false,
});

const sourceSans = localFont({
  src: './fonts/SourceSans3-Upright.woff2',
  variable: '--font-source-sans',
  weight: '200 900',
  display: 'swap',
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: { default: 'Spectral', template: '%s | Spectral' },
  description: 'Build browser audio tools with Spectral.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${openMono.variable} ${sourceSans.variable}`}
      suppressHydrationWarning
    >
      <body className="flex min-h-screen flex-col antialiased">
        <DocsProvider>{children}</DocsProvider>
      </body>
    </html>
  );
}
