import React, { useCallback, useMemo, useState } from 'react';
import clsx from 'clsx';

import { useComponentContext, useTranslationContext } from '../../../context';
import { GlobalModal } from '../../Modal';
import { useStableId } from '../../UtilityComponents/useStableId';
import {
  COLLAPSED_TRANSCRIPT_CHARACTER_LIMIT,
  EXPANDED_TRANSCRIPT_CHARACTER_LIMIT,
  TranscriptState,
  VOICE_RECORDING_TRANSCRIPT_CLASS_NAME,
} from './constants';
import { FullTranscriptViewer } from './FullTranscriptViewer';
import type { VoiceRecordingTranscriptProps } from './types';
import { getTranscriptOverflow, getTranscriptState } from './utils';
import { VoiceRecordingTranscriptHeader } from './VoiceRecordingTranscriptHeader';
import { VoiceRecordingTranscriptLanguage } from './VoiceRecordingTranscriptLanguage';
import { VoiceRecordingTranscriptStatus } from './VoiceRecordingTranscriptStatus';

const rootClassName = VOICE_RECORDING_TRANSCRIPT_CLASS_NAME;
const textClassName = `${rootClassName}__text`;

export const VoiceRecordingTranscript = ({
  attachment,
  collapsedCharacterLimit = COLLAPSED_TRANSCRIPT_CHARACTER_LIMIT,
  expandedCharacterLimit = EXPANDED_TRANSCRIPT_CHARACTER_LIMIT,
  showLanguage = false,
}: VoiceRecordingTranscriptProps) => {
  const { t } = useTranslationContext();
  const { Modal = GlobalModal } = useComponentContext();

  const [isExpanded, setIsExpanded] = useState(false);
  const [isFullTranscriptOpen, setIsFullTranscriptOpen] = useState(false);
  const contentId = useStableId();

  const { voice_transcript: voiceTranscript } = attachment;
  const { languages, text = '' } = voiceTranscript ?? {};

  const transcriptState = getTranscriptState({ voiceTranscript });
  const languageCodes = useMemo(
    () => (showLanguage && languages ? languages.map(({ code }) => code) : []),
    [languages, showLanguage],
  );
  const { exceedsExpandedLimit, isCollapsible } = getTranscriptOverflow({
    collapsedCharacterLimit,
    expandedCharacterLimit,
    text,
  });
  const isClamped = isCollapsible && !isExpanded;
  const isCapped = isExpanded && exceedsExpandedLimit;
  const showsLanguage = languageCodes.length > 0 && !isClamped;

  const toggleExpanded = useCallback(() => setIsExpanded((expanded) => !expanded), []);
  const openFullTranscript = useCallback(() => setIsFullTranscriptOpen(true), []);
  const closeFullTranscript = useCallback(() => setIsFullTranscriptOpen(false), []);

  if (transcriptState === TranscriptState.None) return null;

  if (transcriptState !== TranscriptState.Text) {
    return (
      <div
        className={clsx(rootClassName, `${rootClassName}--${transcriptState}`)}
        data-testid='voice-recording-transcript'
      >
        <VoiceRecordingTranscriptStatus state={transcriptState} />
      </div>
    );
  }

  return (
    <div className={rootClassName} data-testid='voice-recording-transcript'>
      <VoiceRecordingTranscriptHeader
        contentId={contentId}
        isCollapsible={isCollapsible}
        isExpanded={isExpanded}
        onToggle={toggleExpanded}
      />
      <div className={`${rootClassName}__content`} id={contentId}>
        <p
          className={clsx(textClassName, {
            [`${textClassName}--capped`]: isCapped,
            [`${textClassName}--clamped`]: isClamped,
          })}
        >
          {text}
        </p>
        {showsLanguage && (
          <VoiceRecordingTranscriptLanguage languageCodes={languageCodes} />
        )}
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
        <Modal
          className='str-chat__voice-recording-transcript-modal'
          onClose={closeFullTranscript}
          open={isFullTranscriptOpen}
        >
          <FullTranscriptViewer languageCodes={languageCodes} text={text} />
        </Modal>
      )}
    </div>
  );
};
