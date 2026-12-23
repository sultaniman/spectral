/** @file Helpers for copying result metadata. */

/** Copy optional channel labels so result metadata does not share the source array. */
export function copyChannelLabels(channelLabels: readonly string[] | undefined): {
  channelLabels?: string[];
} {
  return channelLabels === undefined ? {} : { channelLabels: [...channelLabels] };
}
