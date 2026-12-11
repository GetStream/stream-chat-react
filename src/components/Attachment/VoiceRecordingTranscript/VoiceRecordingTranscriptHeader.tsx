import React from 'react';

import { useComponentContextIcons, useTranslationContext } from '../../../context';
import { VOICE_RECORDING_TRANSCRIPT_CLASS_NAME } from './constants';

const headerClassName = `${VOICE_RECORDING_TRANSCRIPT_CLASS_NAME}__header`;

export const VoiceRecordingTranscriptHeader = () => {
  const { t } = useTranslationContext();
  const { IconSparkles } = useComponentContextIcons();

  return (
    <div className={headerClassName}>
      <IconSparkles className={`${headerClassName}__icon`} />
      <span className={`${headerClassName}__title`}>
        {t('attachment.voiceRecording.transcript.title', 'Transcript')}
      </span>
    </div>
  );
};
