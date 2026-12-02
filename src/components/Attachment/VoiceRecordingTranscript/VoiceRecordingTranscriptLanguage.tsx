import React, { useMemo } from 'react';

import { useTranslationContext } from '../../../context';
import { VOICE_RECORDING_TRANSCRIPT_CLASS_NAME } from './constants';
import type { VoiceRecordingTranscriptLanguageProps } from './types';
import { getTranscriptLanguagesLabel } from './utils';

export const VoiceRecordingTranscriptLanguage = ({
  languageCodes,
}: VoiceRecordingTranscriptLanguageProps) => {
  const { t, userLanguage } = useTranslationContext();

  const languages = useMemo(
    () => getTranscriptLanguagesLabel({ displayLanguage: userLanguage, languageCodes }),
    [languageCodes, userLanguage],
  );

  return (
    <p className={`${VOICE_RECORDING_TRANSCRIPT_CLASS_NAME}__language`}>
      {t(
        'attachment.voiceRecording.transcript.language.text',
        'Transcribed in {{ languages }}',
        {
          languages,
        },
      )}
    </p>
  );
};
