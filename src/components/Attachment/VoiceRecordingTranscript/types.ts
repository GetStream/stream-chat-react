import type { Attachment, AttachmentTranscriptResponse } from 'stream-chat';

import type { TranscriptState } from './constants';

export type VoiceRecordingTranscriptProps = {
  attachment: Attachment;
  collapsedCharacterLimit?: number;
  expandedCharacterLimit?: number;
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

export type TranscriptOverflowParams = {
  collapsedCharacterLimit: number;
  expandedCharacterLimit: number;
  text: string;
};

export type TranscriptOverflow = {
  exceedsExpandedLimit: boolean;
  isCollapsible: boolean;
};

export type TranscriptLanguageLabelParams = {
  displayLanguage: string;
  languageCode: string;
};

export type TranscriptLanguagesLabelParams = {
  displayLanguage: string;
  languageCodes: string[];
};

export type TranscriptStateParams = {
  voiceTranscript?: AttachmentTranscriptResponse;
};
