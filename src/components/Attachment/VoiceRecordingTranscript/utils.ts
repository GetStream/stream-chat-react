import { TRANSCRIPT_TRUNCATION_SUFFIX } from './constants';

const LAST_WORD_PATTERN = /\s\S*$/;
const NON_WHITESPACE_PATTERN = /\S/;

const getLanguageName = (languageNames: Intl.DisplayNames, code: string) => {
  try {
    return languageNames.of(code) ?? code;
  } catch {
    return code;
  }
};

export const truncateTranscript = (text: string, characterLimit: number) => {
  const trimmedText = text.trim();

  if (trimmedText.length <= characterLimit) {
    return { isTruncated: false, text: trimmedText };
  }

  const cutText = trimmedText.slice(0, characterLimit);
  const cutsInsideWord = NON_WHITESPACE_PATTERN.test(trimmedText[characterLimit]);
  const lastWordStart = cutsInsideWord ? cutText.search(LAST_WORD_PATTERN) : -1;
  const wholeWordsText = lastWordStart > 0 ? cutText.slice(0, lastWordStart) : cutText;

  const truncation = {
    isTruncated: true,
    text: `${wholeWordsText.trimEnd()}${TRANSCRIPT_TRUNCATION_SUFFIX}`,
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
