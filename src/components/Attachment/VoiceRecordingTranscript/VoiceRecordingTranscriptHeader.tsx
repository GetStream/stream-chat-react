import React from 'react';
import clsx from 'clsx';

import { useComponentContextIcons, useTranslationContext } from '../../../context';
import { VOICE_RECORDING_TRANSCRIPT_CLASS_NAME } from './constants';
import type { VoiceRecordingTranscriptHeaderProps } from './types';

const headerClassName = `${VOICE_RECORDING_TRANSCRIPT_CLASS_NAME}__header`;

export const VoiceRecordingTranscriptHeader = ({
  contentId,
  isCollapsible,
  isExpanded,
  onToggle,
}: VoiceRecordingTranscriptHeaderProps) => {
  const { t } = useTranslationContext();
  const { IconChevronDown, IconSparkles } = useComponentContextIcons();

  const title = (
    <>
      <IconSparkles className={`${headerClassName}__icon`} />
      <span className={`${headerClassName}__title`}>
        {t('attachment.voiceRecording.transcript.title', 'Transcript')}
      </span>
    </>
  );

  if (!isCollapsible) return <div className={headerClassName}>{title}</div>;

  return (
    <button
      aria-controls={contentId}
      aria-expanded={isExpanded}
      className={clsx(headerClassName, `${headerClassName}--toggle`, {
        [`${headerClassName}--expanded`]: isExpanded,
      })}
      onClick={onToggle}
      type='button'
    >
      {title}
      <IconChevronDown className={`${headerClassName}__chevron`} />
    </button>
  );
};
