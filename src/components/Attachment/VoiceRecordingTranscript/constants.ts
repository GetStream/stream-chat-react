export const VOICE_RECORDING_TRANSCRIPT_CLASS_NAME =
  'str-chat__message-attachment__voice-recording-transcript';

export const COLLAPSED_TRANSCRIPT_CHARACTER_LIMIT = 120;

export const EXPANDED_TRANSCRIPT_CHARACTER_LIMIT = 480;

export const TranscriptDisplay = {
  Failed: 'failed',
  None: 'none',
  NoSpeech: 'noSpeech',
  Text: 'text',
} as const;
export type TranscriptDisplay =
  (typeof TranscriptDisplay)[keyof typeof TranscriptDisplay];

export const TranscriptStatus = {
  Completed: 'completed',
  Failed: 'failed',
  Pending: 'pending',
} as const;
export type TranscriptStatus = (typeof TranscriptStatus)[keyof typeof TranscriptStatus];
