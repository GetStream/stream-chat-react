import { TRANSCRIPT_TRUNCATION_SUFFIX } from './constants';

const LAST_WORD_PATTERN = /\s\S*$/;
const NON_WHITESPACE_PATTERN = /\S/;
const TRAILING_HIGH_SURROGATE_PATTERN = /[\uD800-\uDBFF]$/;

const getLanguageName = (languageNames: Intl.DisplayNames, code: string) => {
  try {
    return languageNames.of(code) ?? code;
  } catch {
    return code;
  }
};

const getLastWordEndBySegments = (text: string, characterLimit: number) => {
  const segments = new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text);
  let lastWordEnd = 0;

  for (const { index, segment } of segments) {
    const segmentEnd = index + segment.length;
    if (segmentEnd > characterLimit) break;
    lastWordEnd = segmentEnd;
  }

  return lastWordEnd;
};

const getLastWordEndBySpaces = (text: string, characterLimit: number) => {
  const cutsInsideWord = NON_WHITESPACE_PATTERN.test(text[characterLimit]);
  if (!cutsInsideWord) return characterLimit;

  const lastWordStart = text.slice(0, characterLimit).search(LAST_WORD_PATTERN);

  return Math.max(lastWordStart, 0);
};

const getLastWordEnd = (text: string, characterLimit: number) =>
  typeof Intl.Segmenter === 'function'
    ? getLastWordEndBySegments(text, characterLimit)
    : getLastWordEndBySpaces(text, characterLimit);

export const truncateTranscript = (text: string, characterLimit: number) => {
  const trimmedText = text.trim();

  if (trimmedText.length <= characterLimit) {
    return { isTruncated: false, text: trimmedText };
  }

  const lastWordEnd = getLastWordEnd(trimmedText, characterLimit);
  const hardCutText = trimmedText
    .slice(0, characterLimit)
    .replace(TRAILING_HIGH_SURROGATE_PATTERN, '');
  const cutText = lastWordEnd > 0 ? trimmedText.slice(0, lastWordEnd) : hardCutText;

  const truncation = {
    isTruncated: true,
    text: `${cutText.trimEnd()}${TRANSCRIPT_TRUNCATION_SUFFIX}`,
  };

  return truncation;
};

export const getTranscriptLanguagesLabel = (
  languageCodes: string[],
  displayLanguage: string,
) => {
  try {
    const languageNames = new Intl.DisplayNames([displayLanguage], { type: 'language' });
    const names = languageCodes.map((code) => getLanguageName(languageNames, code));

    const label = new Intl.ListFormat([displayLanguage], {
      style: 'long',
      type: 'unit',
    }).format(names);

    return label;
  } catch {
    return languageCodes.join(', ');
  }
};
