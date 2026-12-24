/** @file Bounded binary identifier reading. */

/** Read a fixed-width byte identifier after the caller has checked its bounds. */
export function readIdentifier(bytes: DataView, offset: number, length: number): string {
  let value = '';
  for (let i = 0; i < length; i++)
    value += String.fromCharCode(bytes.getUint8(offset + i));

  return value;
}
