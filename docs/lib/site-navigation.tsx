import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import shell from '@spectrals/playground-shared/shell.module.css';

export const siteNavigation = {
  nav: {
    title: (
      <span className="inline-flex items-center gap-2 whitespace-nowrap [--waveform:currentColor]">
        <span className={shell.brandMark} aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
        Spectral
      </span>
    ),
    url: '/',
  },
  githubUrl: 'https://github.com/sultaniman/spectral',
} satisfies BaseLayoutProps;
