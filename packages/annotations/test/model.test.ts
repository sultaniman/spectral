/** @file Verifies model behavior and contracts. */

import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { cloneJson, cloneJsonObject } from '../src/json.js';
import {
  annotationRegionFromSelection,
  createAnnotation,
  createTextualBody,
  validateIri,
  type AnnotationRegion,
} from '../src/model.js';

const source = 'https://example.org/audio';
const range = { min: 0, max: 1 };

describe('annotation model', () => {
  it('accepts all regions and generates stable identifiers', () => {
    const regions: AnnotationRegion[] = [
      { kind: 'time-point', timeSeconds: 0 },
      { kind: 'time-range', timeSeconds: range },
      { kind: 'frequency-range', frequencyHz: range, channelIndex: 0 },
      { kind: 'time-frequency', timeSeconds: range, frequencyHz: range },
    ];
    const annotations = regions.map((region) => createAnnotation({ source, region }));
    expect(new Set(annotations.map((item) => item.id)).size).toBe(4);
    expect(annotations[0].id).toMatch(/^urn:uuid:/);
    expect(annotations.map((item) => item.region)).toEqual(regions);
  });

  it('rejects invalid coordinates, channels, and IRIs', () => {
    for (const region of [
      { kind: 'time-point', timeSeconds: NaN },
      { kind: 'time-range', timeSeconds: { min: 1, max: 1 } },
      { kind: 'frequency-range', frequencyHz: range, channelIndex: -1 },
      { kind: 'time-range', timeSeconds: range, channelIndex: 0 },
    ]) {
      expect(() =>
        createAnnotation({ source, region: region as AnnotationRegion }),
      ).toThrow();
    }

    expect(() => validateIri('relative/path')).toThrow();
    expect(() =>
      createAnnotation({ source: '', region: { kind: 'time-point', timeSeconds: 0 } }),
    ).toThrow();
  });

  it('snapshots data and safely copies special keys', () => {
    const body = JSON.parse('{"__proto__":{"polluted":true},"nested":[1]}');
    const motivation = ['commenting'];
    const region: AnnotationRegion = {
      kind: 'time-range',
      timeSeconds: { min: 0, max: 2 },
    };
    const result = createAnnotation({ source, region, body, motivation });
    body.nested.push(2);
    motivation.push('tagging');
    expect(result.body).toEqual(
      JSON.parse('{"__proto__":{"polluted":true},"nested":[1]}'),
    );
    expect(result.motivation).toEqual(['commenting']);
    expect(Object.getPrototypeOf(cloneJsonObject(body))).toBe(Object.prototype);
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it('validates and normalizes optional RGB color', () => {
    const options = {
      source,
      region: { kind: 'time-point', timeSeconds: 0 } as const,
      color: '#aBc123',
    };
    const annotation = createAnnotation(options);
    options.color = '#FFFFFF';
    expect(annotation.color).toBe('#ABC123');
    expect(createAnnotation({ ...options, color: undefined })).not.toHaveProperty(
      'color',
    );

    for (const color of [
      'red',
      '#123',
      '#12345678',
      '#ABCXYZ',
      '#123456\n',
      ' #123456',
      '',
      null,
      123,
    ]) {
      expect(() => createAnnotation({ ...options, color: color as string })).toThrow();
    }
  });

  it('rejects non-JSON values and cycles', () => {
    const cyclic: { self?: unknown } = {};
    cyclic.self = cyclic;
    for (const value of [
      undefined,
      NaN,
      Infinity,
      { x: undefined },
      cyclic,
      new Date(),
      // oxlint-disable-next-line eslint/no-sparse-arrays -- Test a missing JSON array item.
      [, 1],
    ]) {
      expect(() => cloneJson(value)).toThrow();
    }
  });

  it('validates IRIs and normalizes optional data', () => {
    for (const iri of [
      'https:///path',
      'http://',
      'https://example.org/%xx',
      'urn:test:\u0001',
    ]) {
      expect(() => validateIri(iri)).toThrow();
    }

    for (const iri of ['urn:uuid:abc', 'https://example.org/音']) validateIri(iri);

    expect(createTextualBody('x', { purpose: undefined })).toEqual({
      type: 'TextualBody',
      value: 'x',
    });
    const result = createAnnotation({
      source,
      region: { kind: 'frequency-range', frequencyHz: range, channelIndex: undefined },
      extra: true,
    } as Parameters<typeof createAnnotation>[0]);
    expect(result.region).toEqual({ kind: 'frequency-range', frequencyHz: range });
    expect(result).not.toHaveProperty('extra');
    expect(cloneJson(runInNewContext('({ nested: [1, 2] })'))).toEqual({
      nested: [1, 2],
    });
  });

  it('creates textual bodies and selection regions', () => {
    expect(createTextualBody('hello', { language: 'en' })).toEqual({
      type: 'TextualBody',
      value: 'hello',
      language: 'en',
    });
    expect(annotationRegionFromSelection({ timeSeconds: range })).toEqual({
      kind: 'time-range',
      timeSeconds: range,
    });
    expect(
      annotationRegionFromSelection({ timeSeconds: range, frequencyHz: range }, 0),
    ).toEqual({
      kind: 'time-frequency',
      timeSeconds: range,
      frequencyHz: range,
      channelIndex: 0,
    });
    expect(() => annotationRegionFromSelection({ timeSeconds: range }, 0)).toThrow();
  });

  it('accepts Web Annotation body resources and rejects nonresource values', () => {
    const region: AnnotationRegion = { kind: 'time-point', timeSeconds: 0 };
    const body = [createTextualBody('hello'), 'https://example.org/body'];
    expect(createAnnotation({ source, region, body }).body).toEqual(body);
    for (const invalid of [
      42,
      null,
      'untyped body text',
      { type: 'TextualBody', value: 42 },
    ]) {
      expect(() => createAnnotation({ source, region, body: invalid })).toThrow();
    }
  });
});
