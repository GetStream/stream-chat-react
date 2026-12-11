import type { Attachment, VOICE_TRANSCRIPT_STATUS } from 'stream-chat';

export type VoiceRecordingTranscriptLanguageProps = {
  languageCodes: string[];
};

export type VoiceRecordingTranscriptStatusProps = {
  status:
    | typeof VOICE_TRANSCRIPT_STATUS.Unavailable
    | typeof VOICE_TRANSCRIPT_STATUS.NoSpeech;
};

export type VoiceRecordingTranscriptViewerProps = {
  languageCodes: string[];
  text: string;
};

export type VoiceRecordingTranscriptProps = {
  /** The voice recording attachment whose `voice_transcript` is shown. */
  attachment: Attachment;
  /**
   * Past this many characters the transcript is cut at the last whole word, ends with "…" and
   * offers the full text in a modal. Defaults to 800.
   */
  characterLimit?: number;
  /**
   * Shows the languages detected in the recording under the transcript, e.g. "Transcribed in
   * English, Spanish". Defaults to false.
   */
  showLanguage?: boolean;
};
