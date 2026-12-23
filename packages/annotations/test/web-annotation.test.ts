/** @file Verifies web annotation behavior and contracts. */

import { describe, expect, it } from 'vitest';
import { createAnnotation, type AnnotationRegion } from '../src/model.js';
import {
  exportWebAnnotation,
  importWebAnnotation,
  W3C_ANNOTATION_CONTEXT,
  SPECTRAL_ANNOTATION_CONTEXT,
  SPECTRAL_ANNOTATION_NAMESPACE,
} from '../src/web-annotation.js';

const regions: AnnotationRegion[] = [
  { kind: 'time-point', timeSeconds: 0 },
  { kind: 'time-range', timeSeconds: { min: 1e-8, max: 1e21 } },
  { kind: 'frequency-range', frequencyHz: { min: 0, max: 400 }, channelIndex: 0 },
  {
    kind: 'time-frequency',
    timeSeconds: { min: 1, max: 2 },
    frequencyHz: { min: 4, max: 8 },
    channelIndex: 0,
  },
];

describe('Web Annotation', () => {
  it.each(regions)('round trips $kind', (region) => {
    const annotation = createAnnotation({
      id: 'urn:test:1',
      source: 'https://example.org/audio',
      region,
      body: { value: 'hello' },
      motivation: ['commenting'],
      color: '#aBc123',
    });
    const document = exportWebAnnotation(annotation);
    expect(importWebAnnotation(document).annotation).toEqual(annotation);
    expect(JSON.stringify(document)).not.toContain('1e-8');
  });

  it.each(['t=1.5,2.25', 't=npt:1.5,2.25', 't=npt:00:00:01.5,00:00:02.25'])(
    'reads external fragment %s',
    (fragment) => {
      const imported = importWebAnnotation({
        '@context': W3C_ANNOTATION_CONTEXT,
        id: 'urn:test:1',
        type: 'Annotation',
        target: `https://example.org/audio#${fragment}`,
      });
      expect(imported.annotation?.region).toEqual({
        kind: 'time-range',
        timeSeconds: { min: 1.5, max: 2.25 },
      });
    },
  );

  it('retains opaque selectors and copies input and output', () => {
    const document = {
      type: 'Annotation',
      id: 'urn:test:1',
      target: {
        type: 'SpecificResource',
        source: 'https://example.org/audio',
        selector: { type: 'SvgSelector', value: '<svg/>' },
      },
      extra: { a: 1 },
    };
    const imported = importWebAnnotation(document);
    document.extra.a = 2;
    expect(imported.annotation).toBeUndefined();
    expect(exportWebAnnotation(imported).extra).toEqual({ a: 1 });
  });

  it('retains inherited contexts and avoids unknown remote contexts', () => {
    const document = {
      type: 'Annotation',
      id: 'urn:test:1',
      target: 'https://example.org/audio#t=1,2',
    };
    const imported = importWebAnnotation(document, W3C_ANNOTATION_CONTEXT);
    expect(imported.annotation).toBeDefined();
    expect(exportWebAnnotation(imported)['@context']).toBe(W3C_ANNOTATION_CONTEXT);
    expect(
      importWebAnnotation({ ...document, '@context': 'https://example.org/context' })
        .annotation,
    ).toBeUndefined();
    expect(
      importWebAnnotation({
        ...document,
        '@context': { target: 'https://example.org/other' },
      }).annotation,
    ).toBeUndefined();
    expect(() => importWebAnnotation({ type: 'AnnotationPage' })).toThrow();
  });
});

describe('projection context safety', () => {
  const base = {
    type: 'Annotation',
    id: 'urn:test:1',
    target: 'https://example.org/audio#t=,1:02.',
  };
  it('requires the standard context and supports omitted start and NPT clock forms', () => {
    expect(importWebAnnotation(base).annotation).toBeUndefined();
    expect(
      importWebAnnotation({ ...base, '@context': W3C_ANNOTATION_CONTEXT }).annotation
        ?.region,
    ).toEqual({
      kind: 'time-range',
      timeSeconds: { min: 0, max: 62 },
    });
    const withBody = importWebAnnotation({
      ...base,
      '@context': W3C_ANNOTATION_CONTEXT,
      bodyValue: 'hello',
    });
    expect(withBody.annotation?.body).toEqual({ type: 'TextualBody', value: 'hello' });
  });
  it('requires a spectral prefix and rejects nested contexts and state', () => {
    const native = createAnnotation({
      id: 'urn:test:1',
      source: 'https://example.org/audio',
      region: { kind: 'time-point', timeSeconds: 1 },
    });
    const doc = exportWebAnnotation(native);
    expect(
      importWebAnnotation({ ...doc, '@context': W3C_ANNOTATION_CONTEXT }).annotation,
    ).toBeUndefined();
    const target = doc.target as Record<string, unknown>;
    const selector = target.selector as Record<string, unknown>;
    expect(
      importWebAnnotation({ ...doc, target: { ...target, state: { type: 'TimeState' } } })
        .annotation,
    ).toBeUndefined();
    expect(
      importWebAnnotation({
        ...doc,
        target: { ...target, selector: { ...selector, '@context': {} } },
      }).annotation,
    ).toBeUndefined();
    expect(
      importWebAnnotation({
        ...doc,
        '@context': [W3C_ANNOTATION_CONTEXT, { spectral: 'https://elsewhere/' }],
      }).annotation,
    ).toBeUndefined();
  });
  it('combines inherited and local contexts without nesting arrays', () => {
    const imported = importWebAnnotation(
      { ...base, '@context': [{ example: 'https://example.org/' }] },
      [W3C_ANNOTATION_CONTEXT],
    );
    expect(exportWebAnnotation(imported)['@context']).toEqual([
      W3C_ANNOTATION_CONTEXT,
      { example: 'https://example.org/' },
    ]);
  });

  it('understands a single embedded source and selector while preserving its metadata', () => {
    const original = {
      '@context': W3C_ANNOTATION_CONTEXT,
      id: 'urn:test:1',
      type: 'Annotation',
      creator: { id: 'urn:person:1' },
      target: [
        {
          source: { id: 'https://example.org/audio', format: 'audio/wav' },
          selector: [{ type: 'FragmentSelector', value: 't=1,2' }],
        },
      ],
    };
    const imported = importWebAnnotation(original);
    expect(imported.annotation?.region).toEqual({
      kind: 'time-range',
      timeSeconds: { min: 1, max: 2 },
    });
    expect(exportWebAnnotation(imported)).toEqual(original);
  });

  it('keeps competing targets, aliased standard terms and conflicting frequency fields opaque', () => {
    const original = exportWebAnnotation(
      createAnnotation({
        id: 'urn:test:1',
        source: 'https://example.org/audio',
        region: {
          kind: 'frequency-range',
          frequencyHz: { min: 0, max: 100 },
          channelIndex: 0,
        },
      }),
    );
    const target = original.target as Record<string, unknown>;
    const selector = target.selector as Record<string, unknown>;
    const conflicting = {
      ...original,
      target: {
        ...target,
        selector: { ...selector, [`${SPECTRAL_ANNOTATION_NAMESPACE}channelIndex`]: 1 },
      },
    };
    const context = original['@context'];
    const aliased = {
      ...original,
      '@context': [
        ...(Array.isArray(context) ? context : [context]),
        { otherTarget: 'http://www.w3.org/ns/oa#hasTarget' },
      ],
    };
    for (const document of [
      conflicting,
      { ...original, target: [target, target] },
      aliased,
    ]) {
      const imported = importWebAnnotation(document);
      expect(imported.annotation).toBeUndefined();
      expect(exportWebAnnotation(imported)).toEqual(document);
    }
  });
});

describe('canonical and legacy Spectral vocabulary', () => {
  const legacy =
    'https://github.com/sultaniman/spectral/blob/main/docs/specs/annotation-vocabulary.md#';
  const point = createAnnotation({
    id: 'urn:test:marker',
    source: 'https://example.org/audio',
    region: { kind: 'time-point', timeSeconds: 1.25 },
    color: '#aBc123',
  });
  const document = exportWebAnnotation(point);

  it('exports the canonical inline context and reads the companion context locally', () => {
    expect(document['@context']).toEqual([
      W3C_ANNOTATION_CONTEXT,
      { spectral: 'https://sultaniman.github.io/spectral/ns/annotation.jsonld#' },
    ]);
    expect(document['spectral:color']).toBe('#ABC123');
    const external = {
      ...document,
      '@context': [W3C_ANNOTATION_CONTEXT, SPECTRAL_ANNOTATION_CONTEXT],
    };
    const imported = importWebAnnotation(external);
    expect(imported.annotation).toEqual(point);
    expect(exportWebAnnotation(imported)).toEqual(external);
  });

  it.each([legacy, SPECTRAL_ANNOTATION_NAMESPACE])(
    'reads compact and full IRI properties for %s',
    (namespace) => {
      const compact = {
        ...document,
        '@context': [W3C_ANNOTATION_CONTEXT, { spectral: namespace }],
      };
      const imported = importWebAnnotation(compact);
      expect(imported.annotation).toEqual(point);
      expect(exportWebAnnotation(imported)).toEqual(compact);
      expect(exportWebAnnotation(imported.annotation!)['@context']).toEqual(
        document['@context'],
      );

      const full = {
        '@context': W3C_ANNOTATION_CONTEXT,
        id: point.id,
        type: 'Annotation',
        target: {
          type: 'SpecificResource',
          source: point.source,
          selector: {
            type: namespace + 'TimePointSelector',
            [namespace + 'timeSeconds']: 1.25,
          },
        },
        [namespace + 'color']: '#aBc123',
      };
      const fullImport = importWebAnnotation(full);
      expect(fullImport.annotation).toEqual(point);
      expect(exportWebAnnotation(fullImport)).toEqual(full);

      const refined = {
        ...full,
        target: {
          ...full.target,
          selector: {
            type: 'FragmentSelector',
            value: 't=0,2',
            refinedBy: {
              type: namespace + 'FrequencyRangeSelector',
              [namespace + 'minFrequencyHz']: 50,
              [namespace + 'maxFrequencyHz']: 400,
              [namespace + 'channelIndex']: 0,
            },
          },
        },
      };
      expect(importWebAnnotation(refined).annotation?.region).toEqual({
        kind: 'time-frequency',
        timeSeconds: { min: 0, max: 2 },
        frequencyHz: { min: 50, max: 400 },
        channelIndex: 0,
      });
    },
  );

  it('keeps malformed and conflicting color values and standard styles in the original document', () => {
    for (const color of [
      'rgb(0,0,0)',
      '#ABC',
      '#01234567',
      '#010203\n',
      null,
      123,
      ['#AABBCC'],
    ]) {
      const raw = {
        ...document,
        'spectral:color': color,
        stylesheet: { type: 'CssStylesheet', value: '.red { color: red }' },
      };
      const imported = importWebAnnotation(raw);
      expect(imported.annotation).toMatchObject({ region: point.region });
      expect(imported.annotation).not.toHaveProperty('color');
      expect(exportWebAnnotation(imported)).toEqual(raw);
    }

    const raw = { ...document, [legacy + 'color']: '#DEADBE' };
    const conflicting = importWebAnnotation(raw);
    expect(conflicting.annotation?.region).toEqual(point.region);
    expect(conflicting.annotation).not.toHaveProperty('color');
    expect(exportWebAnnotation(conflicting)).toEqual(raw);

    const withoutPrefix = {
      ...document,
      '@context': W3C_ANNOTATION_CONTEXT,
      target: 'https://example.org/audio#t=0,2',
    };
    expect(importWebAnnotation(withoutPrefix).annotation?.color).toBeUndefined();
    expect(importWebAnnotation(withoutPrefix).annotation?.region).toEqual({
      kind: 'time-range',
      timeSeconds: { min: 0, max: 2 },
    });
  });

  it('keeps unrecognized namespace rebindings, aliases and conflicting selector properties opaque', () => {
    const contexts = [
      [
        W3C_ANNOTATION_CONTEXT,
        SPECTRAL_ANNOTATION_CONTEXT,
        { spectral: 'https://other.example/' },
      ],
      [W3C_ANNOTATION_CONTEXT, { spectral: legacy, alias: legacy }],
      [W3C_ANNOTATION_CONTEXT, { spectral: legacy, time: legacy + 'timeSeconds' }],
    ];
    for (const context of contexts) {
      const raw = { ...document, '@context': context };
      const imported = importWebAnnotation(raw);
      expect(imported.annotation).toBeUndefined();
      expect(exportWebAnnotation(imported)).toEqual(raw);
    }

    const target = document.target as Record<string, unknown>;
    const selector = target.selector as Record<string, unknown>;
    const raw = {
      ...document,
      target: { ...target, selector: { ...selector, [legacy + 'timeSeconds']: 2 } },
    };
    expect(importWebAnnotation(raw).annotation).toBeUndefined();
  });
});
