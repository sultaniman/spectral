/** Exercise Solid standalone selection resizing, bounded playback, and touch navigation. */

import { expect, test } from '@playwright/test';
import { servePlayground } from './fixtures/playgrounds.js';

test('solid waveform and spectrogram resize committed selections with their handles', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const origin = await servePlayground(page, 'solid');
  const handles = page.locator('[data-spectral-part="selection-handle"]');
  const handleBox = async (id: string) => {
    const marker = handles
      .filter({ visible: true })
      .and(page.locator(`[data-spectral-handle="${id}"]`));
    let box = await marker.boundingBox();

    // The overlay can replace a handle between animation frames.
    if (!box) {
      await expect.poll(async () => (box = await marker.boundingBox())).not.toBeNull();
    }

    if (!box) throw new Error('Missing resize handle');
    return box;
  };
  const dragHandle = async (id: string, x: number, y: number, cancel = false) => {
    const box = await handleBox(id);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 6 });
    if (cancel) await page.keyboard.press('Escape');
    await page.mouse.up();
  };

  await page.goto(`${origin}/player`);
  const waveform = page.locator('.spectral-waveform-svg');
  await expect(waveform.locator('rect').first()).toBeVisible();
  const wave = await waveform.boundingBox();
  if (!wave) throw new Error('Missing waveform');
  await page.mouse.move(wave.x + wave.width * 0.25, wave.y + wave.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(wave.x + wave.width * 0.55, wave.y + wave.height * 0.5, {
    steps: 5,
  });
  await page.mouse.up();
  await expect(handles).toHaveCount(2);
  await expect(handles.first()).toHaveCSS('rx', '0px');
  const waveHost = page.locator('.waveform-host');
  await waveHost.evaluate((element) =>
    element.style.setProperty('--spectral-selection-handle-radius', '3px'),
  );
  await expect(handles.first()).toHaveCSS('rx', '3px');
  await waveHost.evaluate((element) =>
    element.style.removeProperty('--spectral-selection-handle-radius'),
  );
  const waveSelection = page.getByTestId('waveform-selection');
  const before = await waveSelection.innerText();
  await dragHandle('time-min', wave.x + wave.width * 0.1, wave.y + wave.height * 0.5);
  await expect(waveSelection).not.toHaveText(before);
  const leftResized = await waveSelection.innerText();
  expect(leftResized.split('–')[1]).toBe(before.split('–')[1]);
  await dragHandle('time-max', wave.x + wave.width * 0.75, wave.y + wave.height * 0.5);
  await expect(waveSelection).not.toHaveText(leftResized);
  const rightResized = await waveSelection.innerText();
  expect(rightResized.split('–')[0]).toBe(leftResized.split('–')[0]);
  await dragHandle(
    'time-max',
    wave.x + wave.width * 0.9,
    wave.y + wave.height * 0.5,
    true,
  );
  await expect(waveSelection).toHaveText(rightResized);
  await expect(page.getByRole('button', { name: 'Play selected region' })).toBeEnabled();
  const leftBox = await handleBox('time-min');
  await page.mouse.move(
    leftBox.x + leftBox.width / 2 - 3,
    leftBox.y + leftBox.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(wave.x - 6, wave.y + wave.height * 0.5, { steps: 6 });
  await page.mouse.up();
  await expect(waveSelection).toHaveText(/^Selection 0\.00–/);

  await page.getByRole('link', { name: 'Player & spectrogram' }).click();
  await expect(page.getByTestId('spectrogram-analysis-status')).toHaveText(
    'Analysis ready',
  );
  const canvas = page.locator('.spectral-spectrogram-canvas');
  const spectrum = await canvas.boundingBox();
  if (!spectrum) throw new Error('Missing spectrogram');
  await page.mouse.move(
    spectrum.x + spectrum.width * 0.25,
    spectrum.y + spectrum.height * 0.3,
  );
  await page.mouse.down();
  await page.mouse.move(
    spectrum.x + spectrum.width * 0.55,
    spectrum.y + spectrum.height * 0.65,
    { steps: 5 },
  );
  await page.mouse.up();
  await expect(handles).toHaveCount(8);
  const selection = page.getByTestId('spectrogram-selection');
  const [time, frequency] = (await selection.innerText()).split(' · ');
  await dragHandle(
    'time-max-frequency-max',
    spectrum.x + spectrum.width * 0.75,
    spectrum.y + spectrum.height * 0.15,
  );
  const [cornerTime, cornerFrequency] = (await selection.innerText()).split(' · ');
  expect(cornerTime.split('–')[0]).toBe(time.split('–')[0]);
  expect(cornerTime.split('–')[1]).not.toBe(time.split('–')[1]);
  expect(cornerFrequency.split('–')[0]).toBe(frequency.split('–')[0]);
  expect(cornerFrequency.split('–')[1]).not.toBe(frequency.split('–')[1]);
  await dragHandle(
    'frequency-min',
    spectrum.x + spectrum.width * 0.5,
    spectrum.y + spectrum.height * 0.85,
  );
  const [edgeTime, edgeFrequency] = (await selection.innerText()).split(' · ');
  expect(edgeTime).toBe(cornerTime);
  expect(edgeFrequency.split('–')[0]).not.toBe(cornerFrequency.split('–')[0]);
  expect(edgeFrequency.split('–')[1]).toBe(cornerFrequency.split('–')[1]);

  await page.getByRole('button', { name: 'Pan tool' }).click();
  await expect(handles).toHaveCount(0);
  await page.getByRole('button', { name: 'Pan tool' }).click();
  await expect(handles).toHaveCount(8);
  await page.getByRole('button', { name: 'Clear selection' }).click();
  await page.getByRole('combobox', { name: 'Selection mode' }).selectOption('time');
  await page.mouse.move(
    spectrum.x + spectrum.width * 0.2,
    spectrum.y + spectrum.height * 0.5,
  );
  await page.mouse.down();
  await page.mouse.move(
    spectrum.x + spectrum.width * 0.4,
    spectrum.y + spectrum.height * 0.5,
    { steps: 5 },
  );
  await page.mouse.up();
  await expect(handles).toHaveCount(2);
  await expect(selection).not.toContainText('Hz');
  const timeOnly = await selection.innerText();
  await dragHandle(
    'time-max',
    spectrum.x + spectrum.width * 0.6,
    spectrum.y + spectrum.height * 0.5,
  );
  await expect(selection).not.toHaveText(timeOnly);
  await expect(selection).not.toContainText('Hz');
  expect(errors).toEqual([]);
});

test('dragging a selection moves it without resizing and supports cancellation', async ({
  page,
}) => {
  const origin = await servePlayground(page, 'solid');

  for (const kind of ['player', 'spectrogram'] as const) {
    await page.goto(`${origin}/${kind}`);
    const isSpectrogram = kind === 'spectrogram';
    const surface = page.locator(
      isSpectrogram ? '.spectral-spectrogram-canvas' : '.spectral-waveform-svg',
    );
    if (isSpectrogram) {
      await expect(page.getByTestId('spectrogram-analysis-status')).toHaveText(
        'Analysis ready',
      );
    } else {
      await expect(surface.locator('rect').first()).toBeVisible();
    }
    const plot = (await surface.boundingBox())!;
    await page.mouse.move(plot.x + plot.width * 0.2, plot.y + plot.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(plot.x + plot.width * 0.5, plot.y + plot.height * 0.6, {
      steps: 6,
    });
    await page.mouse.up();

    const body = page.locator('[data-spectral-part="selection-body-hitbox"]');
    const preview = page.locator('[data-spectral-part="selection-preview"] rect');
    await expect(body).toBeVisible();
    const original = (await body.boundingBox())!;

    async function moveBody() {
      const x = original.x + original.width / 2;
      const y = original.y + original.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + plot.width * 0.17, y + plot.height * 0.15, { steps: 6 });
      await expect(preview).toBeVisible();
      await expect(body).toBeHidden();
    }

    await moveBody();
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(body).toBeVisible();
    expect(await body.boundingBox()).toEqual(original);
    await expect(preview).toHaveCount(0);

    await moveBody();
    await page.mouse.up();
    await expect(body).toBeVisible();
    await expect(preview).toHaveCount(0);
    const moved = (await body.boundingBox())!;
    expect(moved.x).toBeGreaterThan(original.x);
    if (isSpectrogram) expect(moved.y).toBeGreaterThan(original.y);
    else expect(moved.y).toBeCloseTo(original.y);
    expect(moved.width).toBeCloseTo(original.width, 1);
    expect(moved.height).toBeCloseTo(original.height, 1);
  }
});

for (const kind of ['player', 'spectrogram'] as const) {
  test(`solid ${kind} bounds playback when a region is selected or resized while playing`, async ({
    page,
  }) => {
    const origin = await servePlayground(page, 'solid');
    await page.goto(`${origin}/${kind}`);
    const isSpectrogram = kind === 'spectrogram';
    const plot = page.locator(
      isSpectrogram ? '.spectral-spectrogram-canvas' : '.spectral-waveform-svg',
    );
    await expect(plot).toBeVisible();
    if (isSpectrogram) {
      await expect(page.getByTestId('spectrogram-analysis-status')).toHaveText(
        'Analysis ready',
      );
      await page.getByRole('combobox', { name: 'Selection mode' }).selectOption('time');
    }
    await page.getByRole('combobox', { name: 'Speed', exact: true }).selectOption('2');
    const status = page.getByTestId('player-status');
    const position = page.getByRole('slider', { name: 'Playback position' });
    const selection = page.getByTestId(
      isSpectrogram ? 'spectrogram-selection' : 'waveform-selection',
    );
    const box = (await plot.boundingBox())!;
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(status).toHaveText('playing');
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, {
      steps: 5,
    });
    await page.mouse.up();
    await expect(selection).toContainText('–');
    const selected = await selection.innerText();
    const end = Number(selected.match(/–(\d+\.\d+)/)![1]);
    await expect(status).toHaveText('paused');
    expect(Number(await position.getAttribute('aria-valuenow'))).toBeCloseTo(end, 1);

    await page.getByRole('button', { name: 'Play selected region' }).click();
    await expect(status).toHaveText('playing');
    const endHandle = page.locator(
      '[data-spectral-part="selection-handle"][data-spectral-handle="time-max"]',
    );
    const handle = (await endHandle.boundingBox())!;
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.4, handle.y + handle.height / 2, {
      steps: 5,
    });
    await page.mouse.up();
    await expect(selection).not.toHaveText(selected);
    const resizedEnd = Number((await selection.innerText()).match(/–(\d+\.\d+)/)![1]);
    await expect(status).toHaveText('paused');
    expect(Number(await position.getAttribute('aria-valuenow'))).toBeCloseTo(
      resizedEnd,
      1,
    );
  });
}

test.describe('touch plot navigation', () => {
  test.use({ hasTouch: true });

  test('double-tapping a spectrogram restores both axes in selection and pan modes', async ({
    page,
  }) => {
    const origin = await servePlayground(page, 'solid');
    await page.clock.install();
    await page.goto(`${origin}/spectrogram`);
    await expect(page.getByTestId('spectrogram-analysis-status')).toHaveText(
      'Analysis ready',
    );
    const canvas = page.locator('.spectral-spectrogram-canvas');
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.65, {
      steps: 5,
    });
    await page.mouse.up();
    const selection = page.getByTestId('spectrogram-selection');
    const selected = await selection.innerText();
    const time = page.getByTestId('spectrogram-window');
    const frequency = page.getByTestId('spectrogram-frequency-window');
    const zoom = page.getByRole('button', { name: 'Zoom to selection' });
    const doubleTap = async () => {
      await page.touchscreen.tap(box.x + box.width * 0.5, box.y + box.height * 0.5);
      await page.touchscreen.tap(box.x + box.width * 0.5, box.y + box.height * 0.5);
    };

    await zoom.click();
    await expect(time).not.toHaveText('0.00–6.00 s');
    await expect(frequency).not.toHaveText('0 Hz–12 kHz');
    await doubleTap();
    await expect(time).toHaveText('0.00–6.00 s');
    await expect(frequency).toHaveText('0 Hz–12 kHz');
    await page.clock.fastForward(400);
    await expect(selection).toHaveText(selected);

    await zoom.click();
    await page.getByRole('button', { name: 'Pan tool' }).click();
    await doubleTap();
    await expect(time).toHaveText('0.00–6.00 s');
    await expect(frequency).toHaveText('0 Hz–12 kHz');
    await expect(selection).toHaveText(selected);
  });
});
