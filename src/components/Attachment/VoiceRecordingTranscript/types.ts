import type { Attachment, AttachmentTranscriptResponse } from 'stream-chat';

import type { TranscriptState, TranscriptStatus } from './constants';

export type VoiceTranscript = AttachmentTranscriptResponse & {
  status?: TranscriptStatus;
};

export type VoiceRecordingTranscriptProps = {
  /** The voice recording attachment whose `voice_transcript` is shown. */
  attachment: Attachment;
  /**
   * Past this many characters the transcript collapses to 3 lines behind a toggle in its header.
   * Defaults to 120.
   */
  collapsedCharacterLimit?: number;
  /**
   * Past this many characters the expanded transcript stops at 12 lines and offers the full text
   * in a modal. Defaults to 480.
   */
  expandedCharacterLimit?: number;
  /**
   * Shows the languages detected in the recording under the transcript, e.g. "Transcribed in
   * English, Spanish". Defaults to false.
   */
  showLanguage?: boolean;
};

export type VoiceRecordingTranscriptHeaderProps = {
  contentId: string;
  isCollapsible: boolean;
  isExpanded: boolean;
  onToggle: () => void;
};

export type VoiceRecordingTranscriptLanguageProps = {
  languageCodes: string[];
};

export type VoiceRecordingTranscriptStatusProps = {
  state: typeof TranscriptState.Failed | typeof TranscriptState.NoSpeech;
};

export type FullTranscriptViewerProps = {
  text: string;
  languageCodes?: string[];
};
