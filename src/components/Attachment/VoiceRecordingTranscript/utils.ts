import type { AttachmentTranscriptResponse } from 'stream-chat';

import { TranscriptState } from './constants';

export const getTranscriptState = (
  voiceTranscript?: AttachmentTranscriptResponse,
): TranscriptState => {
  if (!voiceTranscript) return TranscriptState.None;

  const { error, text = '' } = voiceTranscript;

  if (text.trim()) return TranscriptState.Text;
  if (error) return TranscriptState.Failed;

  return TranscriptState.NoSpeech;
};

export const getTranscriptOverflow = (
  text: string,
  collapsedCharacterLimit: number,
  expandedCharacterLimit: number,
) => {
  const { length } = text.trim();

  const overflow = {
    exceedsExpandedLimit: length > expandedCharacterLimit,
    isCollapsible: length > collapsedCharacterLimit,
  };

  return overflow;
};

export const getTranscriptLanguagesLabel = (
  languageCodes: string[],
  displayLanguage: string,
) => {
  try {
    const languageNames = new Intl.DisplayNames([displayLanguage], { type: 'language' });
    const names = languageCodes.map((code) => languageNames.of(code) ?? code);

    const label = new Intl.ListFormat([displayLanguage], {
      style: 'long',
      type: 'unit',
    }).format(names);

    return label;
  } catch {
    return languageCodes.join(', ');
  }
};
