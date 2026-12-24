import { expect, test, type Page } from '@playwright/test';
import { audioFile, servePlayground } from './fixtures/playgrounds.js';

const audioOrigin = 'https://audio.spectral.test';
const remoteUrl = `${audioOrigin}/Remote%20tone.wav?preview=1`;
const recording = audioFile({ frames: 24_000, channels: 1 });

async function submitUrl(page: Page, url: string) {
  await page.getByRole('button', { name: 'Open URL', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Open audio from URL' });
  const input = dialog.getByLabel('Audio URL', { exact: true });
  await expect(input).toBeFocused();
  await input.fill(url);
  await input.press('Enter');
  await expect(dialog).toBeHidden();
}

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} opens a recording from one fetch and preserves it when later fetches fail`, async ({
    page,
  }) => {
    const origin = await servePlayground(page, framework, true);
    const requests: string[] = [];
    await page.route(`${audioOrigin}/**`, async (route) => {
      const url = route.request().url();
      requests.push(url);

      if (url === `${audioOrigin}/unreachable.wav`) {
        await route.abort();
      } else if (url === remoteUrl) {
        await route.fulfill({
          contentType: 'audio/wav',
          headers: { 'Access-Control-Allow-Origin': origin },
          body: recording,
        });
      } else {
        await route.fulfill({
          status: 404,
          headers: { 'Access-Control-Allow-Origin': origin },
        });
      }
    });

    await page.goto(origin);
    const status = page.getByTestId('analysis-status');
    await expect(status).toHaveText('ready');
    const panel = page.getByRole('region', { name: 'Annotations', exact: true });
    await panel.getByRole('button', { name: 'Add', exact: true }).click();
    const editor = page.getByRole('form', { name: 'Annotation editor' });
    const draftLabel = editor.getByLabel('Label', { exact: true });
    await expect(draftLabel).toBeFocused();
    await draftLabel.fill('Keep this draft');

    const trigger = page.getByRole('button', { name: 'Open URL', exact: true });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Open audio from URL' });
    await expect(dialog.getByLabel('Audio URL', { exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(draftLabel).toHaveValue('Keep this draft');
    await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(requests).toEqual([]);

    await submitUrl(page, remoteUrl);
    const header = page.locator('.studio-header');
    await expect(header.locator('strong')).toHaveText('Remote tone.wav');
    await expect(header).toContainText('3.00 s');
    await expect(status).toHaveText('ready');
    const player = page.getByRole('region', { name: 'Audio player' });
    const position = player.getByRole('slider', { name: 'Playback position' });
    await expect(position).toHaveAttribute('aria-valuemax', '3');
    await player.getByRole('button', { name: 'Mute', exact: true }).click();
    await player.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.getByTestId('player-status')).toHaveText('playing');
    await player.getByRole('button', { name: 'Pause', exact: true }).click();
    expect(requests).toEqual([remoteUrl]);

    const missing = `${audioOrigin}/missing.wav`;
    await submitUrl(page, missing);
    await expect(page.getByRole('alert')).toContainText(/404/);
    await expect(header.locator('strong')).toHaveText('Remote tone.wav');
    await expect(position).toHaveAttribute('aria-valuemax', '3');

    const unreachable = `${audioOrigin}/unreachable.wav`;
    await submitUrl(page, unreachable);
    await expect(page.getByRole('alert')).toContainText(/CORS/i);
    await expect(header.locator('strong')).toHaveText('Remote tone.wav');
    await expect(status).toHaveText('ready');
    await expect(position).toHaveAttribute('aria-valuemax', '3');
    expect(requests).toEqual([remoteUrl, missing, unreachable]);
  });
}

for (const framework of ['react', 'solid'] as const) {
  test(`${framework} annotations keeps the current recording when URL replacement is canceled`, async ({
    page,
  }) => {
    const origin = await servePlayground(page, framework, true);
    await page.goto(`${origin}/annotations`);
    const panel = page.getByRole('region', { name: 'Annotations', exact: true });
    await expect(panel.getByRole('heading', { name: 'Annotations (4)' })).toBeVisible();
    await panel.getByRole('button', { name: 'Add', exact: true }).click();
    const editor = page.getByRole('form', { name: 'Annotation editor' });
    await editor.getByLabel('Label', { exact: true }).fill('Keep this annotation');
    await editor.getByRole('button', { name: 'Create', exact: true }).click();
    const added = panel.getByRole('button', { name: /^Keep this annotation/ });
    await expect(added).toBeVisible();

    let fetches = 0;
    await page.route(remoteUrl, async (route) => {
      fetches++;
      await route.fulfill({
        contentType: 'audio/wav',
        headers: { 'Access-Control-Allow-Origin': origin },
        body: recording,
      });
    });
    const confirmation = page.waitForEvent('dialog').then(async (dialog) => {
      const message = dialog.message();
      await dialog.dismiss();
      expect(message).toMatch(/annotations and drafts will be discarded/i);
    });
    await Promise.all([confirmation, submitUrl(page, remoteUrl)]);

    expect(fetches).toBe(0);
    await expect(added).toBeVisible();
    await expect(page.locator('.studio-header strong')).toHaveText('Harmonic study.wav');

    page.once('dialog', (confirmationDialog) => confirmationDialog.accept());
    await submitUrl(page, remoteUrl);
    await expect(page.locator('.studio-header strong')).toHaveText('Remote tone.wav');
    await expect(panel.getByRole('heading', { name: 'Annotations (0)' })).toBeVisible();
    expect(fetches).toBe(1);
  });

  test(`${framework} standalone player and spectrogram routes open URL recordings`, async ({
    page,
  }) => {
    const origin = await servePlayground(page, framework, true);
    await page.route(remoteUrl, (route) =>
      route.fulfill({
        contentType: 'audio/wav',
        headers: { 'Access-Control-Allow-Origin': origin },
        body: recording,
      }),
    );

    for (const [path, kind] of [
      ['/player', 'waveform'],
      ['/spectrogram', 'spectrogram'],
    ]) {
      await page.goto(`${origin}${path}`);
      await expect(page.getByRole('heading', { name: `Player & ${kind}` })).toBeVisible();
      await submitUrl(page, remoteUrl);
      await expect(page.locator('.studio-header strong')).toHaveText('Remote tone.wav');
      await expect(
        page.getByRole('slider', { name: 'Playback position' }),
      ).toHaveAttribute('aria-valuemax', '3');
    }
  });
}
