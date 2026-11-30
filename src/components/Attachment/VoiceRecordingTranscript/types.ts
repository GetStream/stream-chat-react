import type { Attachment } from 'stream-chat';

export type VoiceRecordingTranscriptProps = {
  attachment: Attachment;
  collapsedCharacterLimit?: number;
  expandedCharacterLimit?: number;
};

export type VoiceRecordingTranscriptHeaderProps = {
  contentId: string;
  isCollapsible: boolean;
  isExpanded: boolean;
  onToggle: () => void;
};

export type VoiceRecordingTranscriptLanguageProps = {
  languageCode: string;
};

export type FullTranscriptViewerProps = {
  text: string;
  languageCode?: string;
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
