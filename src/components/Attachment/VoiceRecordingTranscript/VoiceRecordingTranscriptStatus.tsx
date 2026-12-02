import React from 'react';

import { useComponentContextIcons, useTranslationContext } from '../../../context';
import { TranscriptState, VOICE_RECORDING_TRANSCRIPT_CLASS_NAME } from './constants';
import type { VoiceRecordingTranscriptStatusProps } from './types';

const statusClassName = `${VOICE_RECORDING_TRANSCRIPT_CLASS_NAME}__status`;

export const VoiceRecordingTranscriptStatus = ({
  state,
}: VoiceRecordingTranscriptStatusProps) => {
  const { t } = useTranslationContext();
  const { IconSparkles } = useComponentContextIcons();

  const label =
    state === TranscriptState.Failed
      ? t(
          'attachment.voiceRecording.transcript.unavailable.text',
          'Transcript unavailable',
        )
      : t('attachment.voiceRecording.transcript.noSpeech.text', 'No speech detected');

  return (
    <p className={statusClassName}>
      <IconSparkles className={`${statusClassName}__icon`} />
      <span>{label}</span>
    </p>
  );
};
