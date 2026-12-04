import { TranscriptState, TranscriptStatus } from './constants';
import type { VoiceTranscript } from './types';

export const getTranscriptState = (
  voiceTranscript?: VoiceTranscript,
): TranscriptState => {
  if (!voiceTranscript) return TranscriptState.None;

  const { error, status = TranscriptStatus.Completed, text = '' } = voiceTranscript;

  if (text.trim()) return TranscriptState.Text;
  if (error || status === TranscriptStatus.Failed) return TranscriptState.Failed;
  if (status === TranscriptStatus.Completed) return TranscriptState.NoSpeech;

  return TranscriptState.None;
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
