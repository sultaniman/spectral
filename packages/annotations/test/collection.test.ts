/** @file Verifies collection behavior and contracts. */

import { describe, expect, it } from 'vitest';
import {
  exportWebAnnotationCollection,
  exportWebAnnotationPage,
  importWebAnnotationCollection,
  importWebAnnotationPage,
} from '../src/collection.js';
import type { Annotation } from '../src/model.js';

const annotation: Annotation = {
  id: 'urn:annotation:1',
  source: 'https://example.com/audio',
  region: { kind: 'time-point', timeSeconds: 2 },
};

describe('Web Annotation collections', () => {
  it('creates a page and a collection with caller-provided identifiers', () => {
    const page = exportWebAnnotationPage({
      id: 'urn:page:1',
      items: [annotation],
      next: 'urn:page:2',
      startIndex: 0,
    });
    expect(page).toMatchObject({
      id: 'urn:page:1',
      type: 'AnnotationPage',
      next: 'urn:page:2',
      startIndex: 0,
      items: [{ id: annotation.id }],
    });
    const collection = exportWebAnnotationCollection({
      id: 'urn:collection:1',
      pageId: 'urn:page:1',
      items: [annotation],
      label: 'Audio',
    });
    expect(collection).toMatchObject({
      total: 1,
      last: 'urn:page:1',
      label: 'Audio',
      first: { id: 'urn:page:1', partOf: 'urn:collection:1', startIndex: 0 },
    });
    expect(collection.first).not.toHaveProperty('@context');
    expect(
      importWebAnnotationCollection(collection).firstPage?.annotations[0]?.annotation,
    ).toEqual(annotation);
    expect(
      exportWebAnnotationCollection({ id: 'urn:collection:1', items: [] }),
    ).toMatchObject({ total: 0 });
    expect(
      exportWebAnnotationCollection({ id: 'urn:collection:1', items: [] }),
    ).not.toHaveProperty('first');
  });

  it('retains opaque items, links and metadata while inheriting contexts', () => {
    const original = {
      '@context': [
        'http://www.w3.org/ns/anno.jsonld',
        { custom: 'https://example.com/custom' },
      ],
      id: 'urn:collection:1',
      type: 'AnnotationCollection',
      extra: { custom: true },
      first: {
        id: 'urn:page:1',
        type: 'AnnotationPage',
        items: [
          'urn:annotation:link',
          {
            type: 'Annotation',
            id: 'urn:annotation:1',
            target: {
              source: 'https://example.com/audio',
              selector: { type: 'CustomSelector', custom: 1 },
            },
          },
          { type: 'Other' },
        ],
      },
    };
    const imported = importWebAnnotationCollection(original);
    expect(imported.firstPage?.annotations).toHaveLength(1);
    expect(imported.firstPage?.annotations[0]?.annotation).toBeUndefined();
    expect(exportWebAnnotationCollection(imported)).toEqual(original);
    expect(exportWebAnnotationPage(imported.firstPage!)).toMatchObject({
      '@context': original['@context'],
      items: original.first.items,
    });
    original.extra.custom = false;
    expect(exportWebAnnotationCollection(imported)).toMatchObject({
      extra: { custom: true },
    });
    expect(
      importWebAnnotationCollection({ type: 'AnnotationCollection', first: 'urn:page:1' })
        .firstPage,
    ).toBeUndefined();
  });

  it('validates options and copies imported documents', () => {
    expect(() =>
      exportWebAnnotationPage({ id: 'invalid', items: [annotation] }),
    ).toThrow();
    expect(() => exportWebAnnotationPage({ id: 'urn:page:1', items: [] })).toThrow();
    expect(() =>
      exportWebAnnotationPage({ id: 'urn:page:1', items: [annotation], startIndex: -1 }),
    ).toThrow();
    expect(() =>
      exportWebAnnotationCollection({ id: 'urn:collection:1', items: [annotation] }),
    ).toThrow();
    const page = importWebAnnotationPage({
      type: 'AnnotationPage',
      items: [],
      extra: { value: 1 },
    });
    const copy = exportWebAnnotationPage(page);
    expect(copy).toEqual(page.document);
    expect(copy).not.toBe(page.document);
  });
});
