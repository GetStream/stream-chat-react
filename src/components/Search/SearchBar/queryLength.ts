import type { SearchSource } from 'stream-chat';

/** The smallest `maxQueryLength` of the active sources; none when no source sets one. */
export const getMaxQueryLength = (sources: SearchSource[]) =>
  sources.reduce<number | undefined>((limit, source) => {
    if (!source.isActive || typeof source.maxQueryLength !== 'number') return limit;
    return typeof limit === 'number'
      ? Math.min(limit, source.maxQueryLength)
      : source.maxQueryLength;
  }, undefined);

/**
 * Cuts the text to `limit` code points, as the server counts them, so emoji count as one. Not the
 * input's `maxLength`, which counts UTF-16 units and would stop earlier on emoji.
 */
export const limitQuery = (text: string, limit: number | undefined) => {
  if (typeof limit !== 'number') return text;
  const codePoints = Array.from(text);
  return codePoints.length > limit ? codePoints.slice(0, limit).join('') : text;
};
