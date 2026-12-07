import type { ComponentType } from 'react';
import type { Attachment, AttachmentTranscriptResponse } from 'stream-chat';

import type { TranscriptDisplay, TranscriptStatus } from './constants';

export type VoiceTranscript = AttachmentTranscriptResponse & {
  status?: TranscriptStatus;
};

export type VoiceRecordingTranscriptHeaderProps = {
  /** Id of the element holding the transcript text, which the toggle controls. */
  contentId: string;
  /** Whether the transcript is long enough to collapse, which turns the header into a toggle. */
  isCollapsible: boolean;
  /** Whether the collapsible transcript is expanded. */
  isExpanded: boolean;
  /** Expands or collapses the transcript. */
  onToggle: () => void;
};

export type VoiceRecordingTranscriptLanguageProps = {
  /** Codes of the languages detected in the recording, e.g. `['en', 'es']`. */
  languageCodes: string[];
};

export type VoiceRecordingTranscriptStatusProps = {
  /** Whether the transcription failed or found no speech. */
  display: typeof TranscriptDisplay.Failed | typeof TranscriptDisplay.NoSpeech;
};

export type FullTranscriptViewerProps = {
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
   * Past this many characters the transcript collapses to 3 lines behind a toggle in its header.
   * Defaults to 120.
   */
  collapsedCharacterLimit?: number;
  /**
   * Past this many characters the expanded transcript stops at 12 lines and offers the full text
   * in a modal. Defaults to 480.
   */
  expandedCharacterLimit?: number;
  /** Custom UI for the full transcript shown in the modal. Defaults to `FullTranscriptViewer`. */
  FullTranscript?: ComponentType<FullTranscriptViewerProps>;
  /** Custom UI for the title and expand toggle. Defaults to `VoiceRecordingTranscriptHeader`. */
  Header?: ComponentType<VoiceRecordingTranscriptHeaderProps>;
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
