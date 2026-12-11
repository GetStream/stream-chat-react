import type { ComponentType } from 'react';
import type { Attachment, VOICE_TRANSCRIPT_STATUS } from 'stream-chat';

export type VoiceRecordingTranscriptLanguageProps = {
  /** Codes of the languages detected in the recording, e.g. `['en', 'es']`. */
  languageCodes: string[];
};

export type VoiceRecordingTranscriptStatusProps = {
  /** Whether the transcription failed (`unavailable`) or found no speech (`noSpeech`). */
  status:
    | typeof VOICE_TRANSCRIPT_STATUS.Unavailable
    | typeof VOICE_TRANSCRIPT_STATUS.NoSpeech;
};

export type VoiceRecordingTranscriptViewerProps = {
  /** The whole transcript text. */
  text: string;
  /** Codes of the detected languages to list under the text. Defaults to none. */
  languageCodes?: string[];
  /** Custom UI for the detected languages. Defaults to `VoiceRecordingTranscriptLanguage`. */
  Language?: ComponentType<VoiceRecordingTranscriptLanguageProps>;
};

export type VoiceRecordingTranscriptProps = {
  /** The voice recording attachment whose `voice_transcript` is shown. */
  attachment: Attachment;
  /**
   * Past this many characters the transcript is cut at the last whole word, ends with "…" and
   * offers the full text in a modal. Defaults to 800.
   */
  characterLimit?: number;
  /** Custom UI for the full transcript shown in the modal. Defaults to `VoiceRecordingTranscriptViewer`. */
  FullTranscript?: ComponentType<VoiceRecordingTranscriptViewerProps>;
  /** Custom UI for the sparkle icon and title. Defaults to `VoiceRecordingTranscriptHeader`. */
  Header?: ComponentType;
  /** Custom UI for the detected languages. Defaults to `VoiceRecordingTranscriptLanguage`. */
  Language?: ComponentType<VoiceRecordingTranscriptLanguageProps>;
  /**
   * Shows the languages detected in the recording under the transcript, e.g. "Transcribed in
   * English, Spanish". Defaults to false.
   */
  showLanguage?: boolean;
  /**
   * Custom UI for a transcript without text: "Transcript unavailable" or "No speech detected".
   * Defaults to `VoiceRecordingTranscriptStatus`.
   */
  Status?: ComponentType<VoiceRecordingTranscriptStatusProps>;
};
