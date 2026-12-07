import React from 'react';

import { useModalContext, useTranslationContext } from '../../../context';
import { Viewer } from '../../Dialog';
import type { FullTranscriptViewerProps } from './types';
import { VoiceRecordingTranscriptLanguage } from './VoiceRecordingTranscriptLanguage';

const rootClassName = 'str-chat__voice-recording-transcript-viewer';

export const FullTranscriptViewer = ({
  Language = VoiceRecordingTranscriptLanguage,
  languageCodes = [],
  text,
}: FullTranscriptViewerProps) => {
  const { t } = useTranslationContext();
  const { close } = useModalContext();

  return (
    <Viewer.Root className={rootClassName}>
      <Viewer.Header
        close={close}
        title={t('attachment.voiceRecording.transcript.title', 'Transcript')}
      />
      <Viewer.Body className={`${rootClassName}__body`}>
        <p className={`${rootClassName}__text`}>{text}</p>
        {languageCodes.length > 0 && <Language languageCodes={languageCodes} />}
      </Viewer.Body>
    </Viewer.Root>
  );
};
