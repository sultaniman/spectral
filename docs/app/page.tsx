import Image from 'next/image';
import Link from 'next/link';
import { HomeLayout } from 'fumadocs-ui/layouts/home';
import { SpectralDemo, type DemoKind } from '../components/spectral-demo';
import { assetPath } from '../lib/asset-path';
import { siteNavigation } from '../lib/site-navigation';
import styles from './home.module.css';

const demos = [
  {
    title: 'Waveform + player',
    description: 'Scrub audio, select a time range, and loop it with linked playback.',
    href: '/docs/#try-the-waveform',
    kind: 'waveform',
  },
  {
    title: 'Annotations',
    description:
      'Label regions of a recording and export them as Web Annotation JSON-LD.',
    href: '/docs/annotations/#mark-a-region',
    kind: 'annotations',
  },
  {
    title: 'Spectrogram',
    description: 'Zoom into a time–frequency region and audition the selected interval.',
    href: '/docs/spectrogram/#inspect-a-region',
    kind: 'spectrogram',
  },
  {
    title: 'Linked plots',
    description: 'Combine a waveform and spectrogram with shared selection and playback.',
    href: '/docs/concepts/#compose-linked-plots',
    kind: 'composition',
  },
] satisfies { title: string; description: string; href: string; kind: DemoKind }[];

export default function HomePage() {
  return (
    <HomeLayout {...siteNavigation} links={[{ text: 'Docs', url: '/docs' }]}>
      <div className={styles.page}>
        <section className={styles.hero} aria-labelledby="home-title">
          <div className={styles.intro}>
            <h1 id="home-title">Audio analysis in the browser</h1>
            <p>
              Explore recordings with linked waveforms, spectrograms, and playback.
              Analyze samples and annotate regions with a TypeScript toolkit that runs in
              the browser.
            </p>
            <Link className={styles.primary} href="/docs/">
              Get started
            </Link>
          </div>
          <figure className={styles.preview}>
            <figcaption className={styles.previewTitle}>
              <span>Waveform and spectrogram</span>
              <span>16 kHz · mono view</span>
            </figcaption>
            <div className={styles.plotBody}>
              <div className={styles.frequency} aria-hidden="true">
                <span>8 kHz</span>
                <span>4 kHz</span>
                <span>0 Hz</span>
              </div>
              <Image
                src={assetPath('/speech-analysis.png')}
                alt="A speech waveform above its spectrogram, with most energy concentrated at lower frequencies."
                width={1200}
                height={520}
                unoptimized
                preload
              />
            </div>
            <div className={styles.time} aria-hidden="true">
              <span>0 s</span>
              <span>2</span>
              <span>4</span>
              <span>6</span>
              <span>8 s</span>
            </div>
            <p className={styles.credit}>Speech sample generated with Sound</p>
          </figure>
        </section>

        <section id="demos" className={styles.examples} aria-labelledby="demos-title">
          <h2 id="demos-title">Compose your audio tools</h2>
          <div className={styles.examplesList}>
            {demos.map(({ title, description, href, kind }) => (
              <div key={kind} className={styles.example}>
                <div className={styles.exampleDescription}>
                  <h3>{title}</h3>
                  <p>{description}</p>
                  <Link href={href}>Explore the guide →</Link>
                </div>
                <SpectralDemo
                  kind={kind}
                  defaultOpen={kind === 'waveform' || kind === 'annotations'}
                />
              </div>
            ))}
          </div>
        </section>
      </div>
    </HomeLayout>
  );
}
