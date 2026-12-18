import React from 'react';
import type { ReactNode } from 'react';

// Anything that is not a letter, a combining mark (vowel signs, diacritics), a digit or `_`
// separates words, in any script. Variation selectors are marks too, but the one after an emoji
// (U+FE0F in "❤️") belongs to the emoji, so they separate.
const WORD_SEPARATORS = /(?:[^\p{L}\p{M}\p{N}_]|\p{Variation_Selector})+/u;
// The same, captured, so `split()` keeps the separators: words land at even indexes.
const CAPTURED_WORD_SEPARATORS = /((?:[^\p{L}\p{M}\p{N}_]|\p{Variation_Selector})+)/u;
// The accents of Latin, Greek and Cyrillic letters once decomposed (NFD), so "Café" compares as
// "cafe". Only this block: the vowel signs of other scripts are marks too, and dropping them would
// make different words equal.
const COMBINING_DIACRITICS = /[\u0300-\u036f]/g;

/** A word as it is compared: case and accents ignored, as the server matches them. */
const foldWord = (word: string) =>
  word.normalize('NFD').replace(COMBINING_DIACRITICS, '').toLocaleLowerCase();

export type HighlightQueryWordsOptions = {
  /**
   * With `wordsBeforeMatch`, the most characters (code points) kept before the first match: words
   * are dropped from the start until the rest fits, down to none.
   */
  charsBeforeMatch?: number;
  /**
   * Starts the text near the first match, so a one-line row that cuts its end still shows it:
   * with more words than this before the match, it keeps this many and puts "…" before them.
   */
  wordsBeforeMatch?: number;
};

/**
 * Wraps each word of `text` that equals a word of `query`, case and accents ignored, in `<mark>`.
 * Only whole words match, as the server matches them. Returns `text` unchanged when nothing
 * matches.
 */
export const highlightQueryWords = (
  text: string,
  query?: string,
  { charsBeforeMatch, wordsBeforeMatch }: HighlightQueryWordsOptions = {},
): ReactNode => {
  // `SearchController.search()` without an argument leaves no query in its state.
  if (!text || !query) return text;
  const queryWords = new Set(query.split(WORD_SEPARATORS).filter(Boolean).map(foldWord));
  if (queryWords.size === 0) return text;

  const split = text.split(CAPTURED_WORD_SEPARATORS);
  const isMatch = (part: string, index: number) =>
    index % 2 === 0 && queryWords.has(foldWord(part));
  const firstMatch = split.findIndex(isMatch);
  if (firstMatch === -1) return text;

  // Words sit at even indexes, so the match at `firstMatch` has `firstMatch / 2` parts before it.
  // A text that starts with a separator (a quote, an emoji) has an empty first part: not a word.
  const wordCountBeforeMatch = firstMatch / 2 - (split[0] === '' ? 1 : 0);
  let start = 0;
  if (typeof wordsBeforeMatch === 'number' && wordCountBeforeMatch > wordsBeforeMatch) {
    start = firstMatch - 2 * wordsBeforeMatch;
    const lengthBeforeMatch = () =>
      Array.from(split.slice(start, firstMatch).join('')).length;
    while (
      typeof charsBeforeMatch === 'number' &&
      start < firstMatch &&
      lengthBeforeMatch() > charsBeforeMatch
    ) {
      start += 2;
    }
  }

  const parts: ReactNode[] = split.slice(start).map((part, offset) => {
    const index = start + offset;
    if (!isMatch(part, index)) return part;
    return (
      <mark className='str-chat__search-section-item__match' key={index}>
        {part}
      </mark>
    );
  });

  return start > 0 ? ['… ', ...parts] : parts;
};
