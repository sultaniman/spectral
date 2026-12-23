/** Verify the public styling and accessibility hooks of React controls. */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button, Checkbox, Select } from '../src/controls.js';
import { RangeSlider } from '../src/range-slider.js';

describe('React controls', () => {
  it('renders native controls with their public styling attributes', () => {
    const button = renderToStaticMarkup(
      createElement(
        Button,
        { variant: 'primary', controlSize: 'lg', className: 'action' },
        'Go',
      ),
    );
    const select = renderToStaticMarkup(
      createElement(Select, { controlSize: 'sm', 'aria-label': 'Mode' }),
    );
    const checkbox = renderToStaticMarkup(
      createElement(Checkbox, { defaultChecked: true, 'aria-label': 'Loop' }),
    );

    expect(button).toContain('type="button"');
    expect(button).toContain('class="action"');
    expect(button).toContain('data-spectral-variant="primary"');
    expect(button).toContain('data-spectral-size="lg"');
    expect(select).toContain('data-spectral-component="select"');
    expect(select).toContain('data-spectral-size="sm"');
    expect(checkbox).toContain('type="checkbox"');
    expect(checkbox).toContain('checked=""');
    expect(checkbox).toContain('data-spectral-component="checkbox"');
  });

  it('exposes labeled slider parts and its accessible value text', () => {
    const slider = renderToStaticMarkup(
      createElement(RangeSlider, {
        value: 4,
        min: 0,
        max: 10,
        valueText: '4 seconds',
        'aria-label': 'Position',
        onValueChange: () => {},
      }),
    );

    for (const part of ['root', 'control', 'track', 'range', 'thumb', 'input']) {
      expect(slider).toContain(`data-spectral-part="${part}"`);
    }

    expect(slider).toContain('aria-label="Position"');
    expect(slider).toContain('aria-valuetext="4 seconds"');
    expect(slider).toContain('aria-valuenow="4"');
  });
});
