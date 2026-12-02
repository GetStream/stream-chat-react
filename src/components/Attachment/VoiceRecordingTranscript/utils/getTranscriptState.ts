import { TranscriptState } from '../constants';
import type { TranscriptStateParams } from '../types';

export const getTranscriptState = ({
  voiceTranscript,
}: TranscriptStateParams): TranscriptState => {
  if (!voiceTranscript) return TranscriptState.None;

  const { error, text = '' } = voiceTranscript;

  if (text.trim()) return TranscriptState.Text;
  if (error) return TranscriptState.Failed;

  return TranscriptState.NoSpeech;
};
