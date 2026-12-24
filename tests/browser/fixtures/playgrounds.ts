/** Serve built playgrounds, generate small deterministic WAV files, and initialize browser workspaces. */

import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';

/** Serve the built application and static assets through an isolated Playwright origin. */
export async function servePlayground(
  page: Page,
  target: PlaygroundFramework | 'browser-example',
  secure = false,
): Promise<string> {
  const origin = `${secure ? 'https' : 'http'}://spectral-${target}.test`;
  const app = target === 'browser-example' ? target : `${target}-playground`;
  const directory = fileURLToPath(new URL(`../../../apps/${app}/dist/`, import.meta.url));
  await page.route(`${origin}/**`, async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/favicon.ico') {
      await route.fulfill({ status: 204 });
      return;
    }

    const name =
      pathname === '/' ||
      (target !== 'browser-example' && route.request().resourceType() === 'document')
        ? 'index.html'
        : pathname.slice(1);
    const contentType = name.endsWith('.html')
      ? 'text/html'
      : name.endsWith('.css')
        ? 'text/css'
        : name.endsWith('.ttf')
          ? 'font/ttf'
          : 'text/javascript';
    await route.fulfill({ path: join(directory, name), contentType });
  });
  return origin;
}

/** Generate a small PCM16 WAV with a deterministic 440 Hz tone. */
export function audioFile({
  sampleRate = 8000,
  frames = 800,
  channels = 1,
} = {}): Buffer {
  const blockAlign = channels * 2;
  const buffer = Buffer.alloc(44 + frames * blockAlign);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(buffer.length - 8, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(channels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * blockAlign, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(frames * blockAlign, 40);

  for (let frame = 0; frame < frames; frame++) {
    const sample = Math.round(10000 * Math.sin((2 * Math.PI * 440 * frame) / sampleRate));
    for (let channel = 0; channel < channels; channel++) {
      buffer.writeInt16LE(sample, 44 + frame * blockAlign + channel * 2);
    }
  }
  return buffer;
}

/** Frameworks with a built Spectral playground. */
export type PlaygroundFramework = 'react' | 'solid';

/** Detect visible non-grayscale pixels without depending on a particular palette RGB value. */
export function canvasHasColor(canvas: Locator): Promise<boolean> {
  return canvas.evaluate((element: HTMLCanvasElement) => {
    const data = element
      .getContext('2d')!
      .getImageData(0, 0, element.width, element.height).data;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] && (data[i] !== data[i + 1] || data[i] !== data[i + 2]))
        return true;
    }
    return false;
  });
}

/** Open the analysis workspace at a consistent size and capture browser errors. */
export async function openWorkspace(
  page: Page,
  framework: PlaygroundFramework,
): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 900 });

  const origin = await servePlayground(page, framework);
  await page.goto(`${origin}/`);
  await expect(page.getByTestId('analysis-status')).toContainText('ready');

  return errors;
}
