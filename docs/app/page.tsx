import Image from 'next/image';
import Link from 'next/link';
import { HomeLayout } from 'fumadocs-ui/layouts/home';
import { siteNavigation } from '../lib/site-navigation';
import styles from './home.module.css';

const demos = [
  {
    title: 'Waveform + player',
    description: 'Scrub audio, select a time range, and loop it with linked playback.',
    href: '/docs/#try-the-waveform',
  },
  {
    title: 'Spectrogram',
    description: 'Zoom into a time–frequency region and audition the selected interval.',
    href: '/docs/spectrogram/#inspect-a-region',
  },
  {
    title: 'Annotations',
    description:
      'Label regions of a recording and export them as Web Annotation JSON-LD.',
    href: '/docs/annotations/#mark-a-region',
  },
];

export default function HomePage() {
  return (
    <HomeLayout
      {...siteNavigation}
      links={[
        { text: 'Docs', url: '/docs' },
        { text: 'Demos', url: '/#demos' },
      ]}
    >
      <div className={styles.page}>
        <section className={styles.hero} aria-labelledby="home-title">
          <div className={styles.intro}>
            <h1 id="home-title">Build tools for browser audio</h1>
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
                src="/speech-analysis.png"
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
          <h2 id="demos-title">Try Spectral</h2>
          <div className={styles.cards}>
            {demos.map(({ title, description, href }) => (
              <Link key={href} className={styles.card} href={href}>
                <h3>{title}</h3>
                <p>{description}</p>
                <span className={styles.cardArrow} aria-hidden="true">
                  →
                </span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </HomeLayout>
  );
}
