import React, { useMemo } from 'react';
import clsx from 'clsx';

import { useComponentContext, useTranslationContext } from '../../../context';
import { GlobalModal } from '../../Modal';
import { useStableId } from '../../UtilityComponents/useStableId';
import {
  COLLAPSED_TRANSCRIPT_CHARACTER_LIMIT,
  EXPANDED_TRANSCRIPT_CHARACTER_LIMIT,
  TranscriptDisplay,
  VOICE_RECORDING_TRANSCRIPT_CLASS_NAME,
} from './constants';
import { FullTranscriptViewer } from './FullTranscriptViewer';
import { useTranscriptDisclosure } from './hooks';
import type { VoiceRecordingTranscriptProps } from './types';
import { getTranscriptDisplay } from './utils';
import { VoiceRecordingTranscriptHeader } from './VoiceRecordingTranscriptHeader';
import { VoiceRecordingTranscriptLanguage } from './VoiceRecordingTranscriptLanguage';
import { VoiceRecordingTranscriptStatus } from './VoiceRecordingTranscriptStatus';

const rootClassName = VOICE_RECORDING_TRANSCRIPT_CLASS_NAME;

export const VoiceRecordingTranscript = ({
  attachment,
  collapsedCharacterLimit = COLLAPSED_TRANSCRIPT_CHARACTER_LIMIT,
  expandedCharacterLimit = EXPANDED_TRANSCRIPT_CHARACTER_LIMIT,
  FullTranscript = FullTranscriptViewer,
  Header = VoiceRecordingTranscriptHeader,
  Language = VoiceRecordingTranscriptLanguage,
  showLanguage = false,
  Status = VoiceRecordingTranscriptStatus,
}: VoiceRecordingTranscriptProps) => {
  const { t } = useTranslationContext();
  const { Modal = GlobalModal } = useComponentContext();

  const { languages, text = '' } = attachment.voice_transcript ?? {};
  const {
    closeFullTranscript,
    exceedsExpandedLimit,
    isCapped,
    isClamped,
    isCollapsible,
    isExpanded,
    isFullTranscriptOpen,
    openFullTranscript,
    toggleExpanded,
  } = useTranscriptDisclosure(text, collapsedCharacterLimit, expandedCharacterLimit);
  const contentId = useStableId();

  const transcriptDisplay = getTranscriptDisplay(attachment.voice_transcript);
  const languageCodes = useMemo(
    () => (showLanguage && languages ? languages.map(({ code }) => code) : []),
    [languages, showLanguage],
  );

  if (transcriptDisplay === TranscriptDisplay.None) return null;

  if (transcriptDisplay !== TranscriptDisplay.Text) {
    return (
      <div className={rootClassName} data-testid='voice-recording-transcript'>
        <Status display={transcriptDisplay} />
      </div>
    );
  }

  return (
    <div
      className={clsx(rootClassName, {
        [`${rootClassName}--capped`]: isCapped,
        [`${rootClassName}--clamped`]: isClamped,
        [`${rootClassName}--expanded`]: isExpanded,
      })}
      data-testid='voice-recording-transcript'
    >
      <Header
        contentId={contentId}
        isCollapsible={isCollapsible}
        isExpanded={isExpanded}
        onToggle={toggleExpanded}
      />
      <div className={`${rootClassName}__content`} id={contentId}>
        <p className={`${rootClassName}__text`}>{text}</p>
        {languageCodes.length > 0 && <Language languageCodes={languageCodes} />}
        {isCapped && (
          <button
            className={`${rootClassName}__view-full-button`}
            onClick={openFullTranscript}
            type='button'
          >
            {t(
              'attachment.voiceRecording.transcript.viewFull.label',
              'View full transcript',
            )}
          </button>
        )}
      </div>
      {exceedsExpandedLimit && (
        <Modal onClose={closeFullTranscript} open={isFullTranscriptOpen}>
          <FullTranscript Language={Language} languageCodes={languageCodes} text={text} />
        </Modal>
      )}
    </div>
  );
};
