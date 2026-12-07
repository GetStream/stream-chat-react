import React, { useCallback, useMemo, useState } from 'react';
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
import type { VoiceRecordingTranscriptProps } from './types';
import { getTranscriptDisplay, getTranscriptOverflow } from './utils';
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

  const [isExpanded, setIsExpanded] = useState(false);
  const [isFullTranscriptOpen, setIsFullTranscriptOpen] = useState(false);
  const contentId = useStableId();

  const { languages, text = '' } = attachment.voice_transcript ?? {};

  const transcriptDisplay = getTranscriptDisplay(attachment.voice_transcript);
  const languageCodes = useMemo(
    () => (showLanguage && languages ? languages.map(({ code }) => code) : []),
    [languages, showLanguage],
  );
  const { exceedsExpandedLimit, isCollapsible } = getTranscriptOverflow(
    text,
    collapsedCharacterLimit,
    expandedCharacterLimit,
  );
  const isClamped = isCollapsible && !isExpanded;
  const isCapped = isExpanded && exceedsExpandedLimit;

  const toggleExpanded = useCallback(() => setIsExpanded((expanded) => !expanded), []);
  const openFullTranscript = useCallback(() => setIsFullTranscriptOpen(true), []);
  const closeFullTranscript = useCallback(() => setIsFullTranscriptOpen(false), []);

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
