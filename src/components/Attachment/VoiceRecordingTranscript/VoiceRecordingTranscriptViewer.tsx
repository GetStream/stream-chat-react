import React from 'react';

import { useModalContext, useTranslationContext } from '../../../context';
import { Viewer } from '../../Dialog';
import { getTextDirAttribute } from '../../../utils/textDirection';
import { VOICE_RECORDING_TRANSCRIPT_CLASS_NAME } from './constants';
import type { VoiceRecordingTranscriptViewerProps } from './types';
import { VoiceRecordingTranscriptLanguage } from './VoiceRecordingTranscriptLanguage';

const viewerClassName = `${VOICE_RECORDING_TRANSCRIPT_CLASS_NAME}-viewer`;

export const VoiceRecordingTranscriptViewer = ({
  languageCodes,
  text,
}: VoiceRecordingTranscriptViewerProps) => {
  const { t } = useTranslationContext();
  const { close } = useModalContext();

  return (
    <Viewer.Root className={viewerClassName}>
      <Viewer.Header
        close={close}
        title={t('attachment.voiceRecording.transcript.title', 'Transcript')}
      />
      <Viewer.Body className={`${viewerClassName}__body`}>
        <p className={`${viewerClassName}__text`} dir={getTextDirAttribute(text)}>
          {text}
        </p>
        {languageCodes.length > 0 && (
          <VoiceRecordingTranscriptLanguage languageCodes={languageCodes} />
        )}
      </Viewer.Body>
    </Viewer.Root>
  );
};
