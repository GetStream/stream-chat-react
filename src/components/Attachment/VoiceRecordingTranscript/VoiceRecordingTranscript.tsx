import React, { useCallback, useState } from 'react';
import clsx from 'clsx';

import { useComponentContext, useTranslationContext } from '../../../context';
import { GlobalModal } from '../../Modal';
import { useStableId } from '../../UtilityComponents/useStableId';
import {
  COLLAPSED_TRANSCRIPT_CHARACTER_LIMIT,
  EXPANDED_TRANSCRIPT_CHARACTER_LIMIT,
  VOICE_RECORDING_TRANSCRIPT_CLASS_NAME,
} from './constants';
import { FullTranscriptViewer } from './FullTranscriptViewer';
import type { VoiceRecordingTranscriptProps } from './types';
import { getTranscriptOverflow } from './utils';
import { VoiceRecordingTranscriptHeader } from './VoiceRecordingTranscriptHeader';
import { VoiceRecordingTranscriptLanguage } from './VoiceRecordingTranscriptLanguage';

const rootClassName = VOICE_RECORDING_TRANSCRIPT_CLASS_NAME;
const textClassName = `${rootClassName}__text`;

export const VoiceRecordingTranscript = ({
  attachment,
  collapsedCharacterLimit = COLLAPSED_TRANSCRIPT_CHARACTER_LIMIT,
  expandedCharacterLimit = EXPANDED_TRANSCRIPT_CHARACTER_LIMIT,
}: VoiceRecordingTranscriptProps) => {
  const { t } = useTranslationContext();
  const { Modal = GlobalModal } = useComponentContext();

  const [isExpanded, setIsExpanded] = useState(false);
  const [isFullTranscriptOpen, setIsFullTranscriptOpen] = useState(false);
  const contentId = useStableId();

  const { voice_transcript: { languages = [], text = '' } = {} } = attachment;
  const [{ code: languageCode } = { code: undefined }] = languages;
  const { exceedsExpandedLimit, isCollapsible } = getTranscriptOverflow({
    collapsedCharacterLimit,
    expandedCharacterLimit,
    text,
  });
  const isClamped = isCollapsible && !isExpanded;
  const isCapped = isExpanded && exceedsExpandedLimit;
  const showsLanguage = !!languageCode && !isClamped;

  const toggleExpanded = useCallback(() => setIsExpanded((expanded) => !expanded), []);
  const openFullTranscript = useCallback(() => setIsFullTranscriptOpen(true), []);
  const closeFullTranscript = useCallback(() => setIsFullTranscriptOpen(false), []);

  if (!text.trim()) return null;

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
          <VoiceRecordingTranscriptLanguage languageCode={languageCode} />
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
          <FullTranscriptViewer languageCode={languageCode} text={text} />
        </Modal>
      )}
    </div>
  );
};
