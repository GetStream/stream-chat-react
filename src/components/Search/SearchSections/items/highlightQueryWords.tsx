import React from 'react';
import type { ReactNode } from 'react';

// Anything that is not a letter, a combining mark (vowel signs, diacritics), a digit or `_`
// separates words, in any script. Variation selectors are marks too, but the one after an emoji
// (U+FE0F in "❤️") belongs to the emoji, so they separate.
const WORD_SEPARATORS = /(?:[^\p{L}\p{M}\p{N}_]|\p{Variation_Selector})+/u;
// The same, captured, so `split()` keeps the separators: words land at even indexes.
const CAPTURED_WORD_SEPARATORS = /((?:[^\p{L}\p{M}\p{N}_]|\p{Variation_Selector})+)/u;

/**
 * Wraps each word of `text` that equals a word of `query`, case ignored, in `<mark>`. Only whole
 * words match, as the server matches them. Returns `text` unchanged when nothing matches.
 */
export const highlightQueryWords = (text: string, query?: string): ReactNode => {
  // `SearchController.search()` without an argument leaves no query in its state.
  if (!text || !query) return text;
  const queryWords = new Set(
    query
      .split(WORD_SEPARATORS)
      .filter(Boolean)
      .map((word) => word.toLocaleLowerCase()),
  );
  if (queryWords.size === 0) return text;

  let matched = false;
  const parts = text.split(CAPTURED_WORD_SEPARATORS).map((part, index) => {
    if (index % 2 === 1 || !queryWords.has(part.toLocaleLowerCase())) return part;
    matched = true;
    return (
      <mark className='str-chat__search-section-item__match' key={index}>
        {part}
      </mark>
    );
  });

  return matched ? parts : text;
};
