import type { TranscriptLanguageLabelParams } from '../types';

export const getTranscriptLanguageLabel = ({
  displayLanguage,
  languageCode,
}: TranscriptLanguageLabelParams) => {
  try {
    const languageNames = new Intl.DisplayNames([displayLanguage], { type: 'language' });
    const label = languageNames.of(languageCode) ?? languageCode;
    return label;
  } catch {
    return languageCode;
  }
};
