import type { AttachmentTranscriptResponse } from 'stream-chat';

import { TranscriptDisplay, TranscriptStatus } from './constants';

export const getTranscriptDisplay = (
  voiceTranscript?: AttachmentTranscriptResponse,
): TranscriptDisplay => {
  if (!voiceTranscript) return TranscriptDisplay.None;

  const { error, status = TranscriptStatus.Completed, text = '' } = voiceTranscript;

  if (text.trim()) return TranscriptDisplay.Text;
  if (error || status === TranscriptStatus.Failed) return TranscriptDisplay.Failed;
  if (status === TranscriptStatus.Completed) return TranscriptDisplay.NoSpeech;

  return TranscriptDisplay.None;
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
