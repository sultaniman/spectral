/** @file JSON validation and defensive cloning for annotation documents. */

/** JSON-compatible value accepted in annotation documents. */
export type JsonValue =
  | null
  | string
  | number
  | boolean
  | JsonObject
  | readonly JsonValue[];
/** String-keyed JSON object. */
export interface JsonObject {
  readonly [key: string]: JsonValue;
}

/** Copy JSON data, rejecting values that JSON serialization would silently alter. */
export function cloneJson(value: unknown): JsonValue {
  const ancestors = new Set<object>();

  /** Copy one value; track the active path to reject cycles while allowing shared objects. */
  function copy(input: unknown): JsonValue {
    if (input === null || typeof input === 'string' || typeof input === 'boolean')
      return input;
    if (typeof input === 'number' && Number.isFinite(input)) return input;
    if (typeof input !== 'object') throw new TypeError('Expected JSON data');
    if (ancestors.has(input)) throw new TypeError('JSON data must not contain cycles');

    const prototype = Object.getPrototypeOf(input);
    if (
      !Array.isArray(input) &&
      prototype !== null &&
      (Object.getPrototypeOf(prototype) !== null ||
        typeof prototype.constructor !== 'function' ||
        Function.prototype.toString.call(prototype.constructor) !==
          Function.prototype.toString.call(Object))
    ) {
      throw new TypeError('Expected a plain JSON object');
    }

    ancestors.add(input);
    try {
      if (Array.isArray(input)) {
        return Array.from({ length: input.length }, (_, index) => {
          if (!Object.hasOwn(input, index))
            throw new TypeError('JSON arrays must not contain holes');

          return copy(input[index]);
        });
      }

      const result: Record<string, JsonValue> = {};
      for (const [key, item] of Object.entries(input)) {
        Object.defineProperty(result, key, {
          value: copy(item),
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }

      return result;
    } finally {
      ancestors.delete(input);
    }
  }

  return copy(value);
}

/** Validate and copy a JSON object. */
export function cloneJsonObject(value: unknown): JsonObject {
  const result = cloneJson(value);
  if (result === null || typeof result !== 'object' || Array.isArray(result)) {
    throw new TypeError('Expected a JSON object');
  }

  return result as JsonObject;
}
