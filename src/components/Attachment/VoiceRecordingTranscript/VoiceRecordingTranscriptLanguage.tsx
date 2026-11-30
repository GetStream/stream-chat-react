import React, { useMemo } from 'react';

import { useTranslationContext } from '../../../context';
import { VOICE_RECORDING_TRANSCRIPT_CLASS_NAME } from './constants';
import type { VoiceRecordingTranscriptLanguageProps } from './types';
import { getTranscriptLanguageLabel } from './utils';

export const VoiceRecordingTranscriptLanguage = ({
  languageCode,
}: VoiceRecordingTranscriptLanguageProps) => {
  const { t, userLanguage } = useTranslationContext();

  const language = useMemo(
    () => getTranscriptLanguageLabel({ displayLanguage: userLanguage, languageCode }),
    [languageCode, userLanguage],
  );

  return (
    <p className={`${VOICE_RECORDING_TRANSCRIPT_CLASS_NAME}__language`}>
      {t(
        'attachment.voiceRecording.transcript.language.text',
        'Transcribed in {{ language }}',
        {
          language,
        },
      )}
    </p>
  );
};
