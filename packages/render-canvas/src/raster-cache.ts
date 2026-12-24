/** Retains bounded, reusable spectrogram raster columns. */

const defaultMaxCacheBytes = 16 * 1024 ** 2;
const defaultMaxCachedColumns = 4096;

/** Cumulative cache counters and current retained column size. */
export interface SpectrogramRasterCacheSnapshot {
  readonly hits: number;
  readonly misses: number;
  readonly evictions: number;
  readonly bytes: number;
  readonly columns: number;
}

/** Caller-owned raster cache with explicit clearing and diagnostics. */
export interface SpectrogramRasterCache {
  clear(): void;
  getSnapshot(): SpectrogramRasterCacheSnapshot;
}

/** Limits on retained raster bytes and columns. */
export interface SpectrogramRasterCacheOptions {
  readonly maxBytes?: number;
  readonly maxColumns?: number;
}

/** Least-recently-used raster columns for one active display mapping. */
export class RasterCache implements SpectrogramRasterCache {
  private readonly identities = new WeakMap<object, number>();
  private nextIdentity = 0;
  private readonly entries = new Map<string, Uint32Array>();
  private hits = 0;
  private misses = 0;
  private evictions = 0;
  private bytes = 0;
  private mapping: { intensity: object; palette: object; bins: Float64Array } | undefined;
  private readonly maxBytes: number;
  private readonly maxColumns: number;

  constructor(options: SpectrogramRasterCacheOptions = {}) {
    this.maxBytes = options.maxBytes ?? defaultMaxCacheBytes;
    this.maxColumns = options.maxColumns ?? defaultMaxCachedColumns;
    if (
      !Number.isSafeInteger(this.maxBytes) ||
      this.maxBytes < 0 ||
      !Number.isSafeInteger(this.maxColumns) ||
      this.maxColumns < 0
    ) {
      throw new RangeError('Cache limits must be nonnegative safe integers');
    }
  }

  prepare(intensity: object, palette: object, bins: Float64Array): void {
    const previous = this.mapping;
    if (
      previous?.intensity === intensity &&
      previous.palette === palette &&
      previous.bins.length === bins.length &&
      previous.bins.every((bin, row) => bin === bins[row])
    )
      return;
    // Keep a single active color and frequency mapping. Time navigation can retain its columns.
    this.clear();
    this.mapping = { intensity, palette, bins };
  }

  canRetain(byteLength: number): boolean {
    return this.maxColumns > 0 && byteLength <= this.maxBytes;
  }

  key(source: object, offset: number): string {
    return `${this.id(source)}:${offset}`;
  }

  private id(object: object): number {
    let id = this.identities.get(object);
    if (id === undefined) {
      id = ++this.nextIdentity;
      this.identities.set(object, id);
    }

    return id;
  }

  get(key: string): Uint32Array | undefined {
    const value = this.entries.get(key);
    if (!value) {
      this.misses++;
      return undefined;
    }

    this.hits++;
    // Map insertion order makes a successful read the most recently used entry.
    this.entries.delete(key);
    this.entries.set(key, value);
    return value;
  }

  set(key: string, value: Uint32Array): void {
    if (!this.canRetain(value.byteLength)) return;
    while (
      this.entries.size >= this.maxColumns ||
      this.bytes + value.byteLength > this.maxBytes
    ) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      const removed = this.entries.get(oldest)!;
      this.entries.delete(oldest);
      this.bytes -= removed.byteLength;
      this.evictions++;
    }

    this.entries.set(key, value);
    this.bytes += value.byteLength;
  }

  clear(): void {
    this.entries.clear();
    this.bytes = 0;
    this.mapping = undefined;
  }

  getSnapshot(): SpectrogramRasterCacheSnapshot {
    return {
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      bytes: this.bytes,
      columns: this.entries.size,
    };
  }
}

/** Create a bounded cache for reuse across spectrogram draws. */
export function createSpectrogramRasterCache(
  options?: SpectrogramRasterCacheOptions,
): SpectrogramRasterCache {
  return new RasterCache(options);
}
