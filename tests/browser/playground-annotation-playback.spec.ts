/** Verify bounded annotation audition and independent transport selection. */
import { expect, test, type Page } from '@playwright/test';
import {
  exportWebAnnotationCollection,
  type Annotation,
} from '../../packages/annotations/src/index.js';
import { openWorkspace, servePlayground } from './fixtures/playgrounds.js';

const source = 'urn:spectral:playground:harmonic-study';
const annotations: Annotation[] = [
  {
    id: 'urn:annotation:audition-interval',
    source,
    region: { kind: 'time-range', timeSeconds: { min: 3, max: 4.8 } },
    body: { type: 'TextualBody', value: 'Interval' },
  },
  {
    id: 'urn:annotation:audition-cue',
    source,
    region: {
      kind: 'time-frequency',
      timeSeconds: { min: 1.25, max: 2.25 },
      frequencyHz: { min: 2200, max: 4200 },
      channelIndex: 0,
    },
    body: { type: 'TextualBody', value: 'Cue' },
  },
  {
    id: 'urn:annotation:audition-marker',
    source,
    region: { kind: 'time-point', timeSeconds: 5.2 },
    body: { type: 'TextualBody', value: 'Marker' },
  },
  {
    id: 'urn:annotation:audition-band',
    source,
    region: { kind: 'frequency-range', frequencyHz: { min: 6000, max: 8000 } },
    body: { type: 'TextualBody', value: 'Band' },
  },
];

async function importAnnotations(page: Page) {
  await page.getByLabel('Import annotations', { exact: true }).setInputFiles({
    name: 'audition.jsonld',
    mimeType: 'application/ld+json',
    buffer: Buffer.from(
      JSON.stringify(
        exportWebAnnotationCollection({
          id: 'urn:collection:audition',
          pageId: 'urn:page:audition',
          items: annotations,
        }),
      ),
    ),
  });
}

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} annotation rows audition their own time bounds and preserve playback selection`, async ({
    page,
  }) => {
    const errors = await openWorkspace(page, framework);
    const panel = page.getByRole('region', { name: 'Annotations', exact: true });
    const transport = page.getByRole('region', { name: 'Audio player' });
    const position = transport.getByRole('slider', { name: 'Playback position' });
    const status = page.getByTestId('player-status');
    const selection = page.getByTestId('selection-readout');
    const time = async () => Number(await position.getAttribute('aria-valuenow'));
    const action = (name: string) => panel.getByRole('button', { name, exact: true });
    const playInterval = action('Play Interval');
    const stopInterval = action('Stop Interval');
    const playCue = action('Play Cue');
    const stopCue = action('Stop Cue');

    // Keep an ordinary time selection disjoint from the annotation intervals.
    const plot = (await page
      .locator('.waveform-host .spectral-waveform-svg')
      .boundingBox())!;
    await page.mouse.move(plot.x + plot.width * 0.02, plot.y + plot.height / 2);
    await page.mouse.down();
    await page.mouse.move(plot.x + plot.width * 0.12, plot.y + plot.height / 2, {
      steps: 5,
    });
    await page.mouse.up();
    await expect(selection).toContainText('–');
    const selectedRange = await selection.innerText();
    const selectedEnd = Number(selectedRange.match(/–\s*(\d+(?:\.\d+)?)/)![1]);

    await importAnnotations(page);
    await expect(playInterval).toBeEnabled();
    await expect(playCue).toBeEnabled();
    await expect(action('Jump to Marker')).toBeEnabled();
    await expect(action('Play Marker')).toHaveCount(0);
    await expect(action('Play Band')).toHaveCount(0);
    const band = panel.getByRole('button', { name: /^Band / });
    await band.click();
    await expect(band).toHaveAttribute('aria-pressed', 'true');

    // Audition starts at the annotation, even with an active playback selection elsewhere.
    await transport
      .getByRole('combobox', { name: 'Speed', exact: true })
      .selectOption('0.5');
    await playInterval.focus();
    await playInterval.press('Enter');
    await expect(stopInterval).toBeVisible();
    await expect(status).toHaveText('playing');
    await expect.poll(time).toBeGreaterThanOrEqual(3);
    expect(await time()).toBeLessThan(4.8);
    await expect(band).toHaveAttribute('aria-pressed', 'true');
    await expect(selection).toHaveText(selectedRange);
    await stopInterval.click();
    await expect(status).toHaveText('paused');
    await expect(playInterval).toBeVisible();
    expect(await time()).toBeGreaterThanOrEqual(3);
    expect(await time()).toBeLessThan(4.8);

    // Starting another row replaces the audition; natural end restores its Play action.
    await playInterval.click();
    await expect(stopInterval).toBeVisible();
    await playCue.click();
    await expect(stopCue).toBeVisible();
    await expect(playInterval).toBeVisible();
    await expect
      .poll(async () => {
        const current = await time();
        return current >= 1.25 && current < 2.25;
      })
      .toBe(true);
    await transport
      .getByRole('combobox', { name: 'Speed', exact: true })
      .selectOption('2');
    await expect(status).toHaveText('paused');
    await expect(playCue).toBeVisible();
    expect(await time()).toBeCloseTo(2.25, 1);
    await expect(selection).toHaveText(selectedRange);

    // A marker jumps to a single timestamp and releases the audition.
    await playInterval.click();
    await expect(stopInterval).toBeVisible();
    await action('Jump to Marker').click();
    await expect(status).toHaveText('paused');
    await expect(playInterval).toBeVisible();
    await expect.poll(time).toBeCloseTo(5.2, 1);
    await expect(selection).toHaveText(selectedRange);

    // The main transport still plays the ordinary selection after the audition ends.
    await transport
      .getByRole('button', { name: 'Play selected region', exact: true })
      .click();
    await expect.poll(time).toBeCloseTo(selectedEnd, 1);
    await expect(status).toHaveText('paused');
    await expect(selection).toHaveText(selectedRange);
    expect(errors).toEqual([]);
  });
}

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} dedicated annotations page resets audition on source replacement`, async ({
    page,
  }) => {
    const origin = await servePlayground(page, framework);
    await page.goto(`${origin}/annotations`);
    const panel = page.getByRole('region', { name: 'Annotations', exact: true });
    const play = panel.getByRole('button', { name: 'Play First note', exact: true });
    const stop = panel.getByRole('button', { name: 'Stop First note', exact: true });
    await expect(play).toBeEnabled();
    await page.getByRole('combobox', { name: 'Speed', exact: true }).selectOption('0.5');
    await play.click();
    await expect(stop).toBeVisible();
    await expect(page.getByTestId('player-status')).toHaveText('playing');

    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Load sample', exact: true }).click();
    await expect(page.getByTestId('analysis-indicator')).toHaveAttribute(
      'data-status',
      'ready',
    );
    await expect(play).toBeEnabled();
    await expect(stop).toHaveCount(0);
    await expect(page.getByTestId('player-status')).toHaveText('paused');
  });
}
