import type { TranscriptLanguagesLabelParams } from '../types';
import { getTranscriptLanguageLabel } from './getTranscriptLanguageLabel';

const joinLanguageNames = (displayLanguage: string, names: string[]) => {
  try {
    const listFormat = new Intl.ListFormat([displayLanguage], {
      style: 'long',
      type: 'unit',
    });
    return listFormat.format(names);
  } catch {
    return names.join(', ');
  }
};

export const getTranscriptLanguagesLabel = ({
  displayLanguage,
  languageCodes,
}: TranscriptLanguagesLabelParams) => {
  const names = languageCodes.map((languageCode) =>
    getTranscriptLanguageLabel({ displayLanguage, languageCode }),
  );

  const label = joinLanguageNames(displayLanguage, names);

  return label;
};
