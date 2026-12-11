import React, { useCallback, useMemo, useState } from 'react';
import { getVoiceTranscriptStatus, VOICE_TRANSCRIPT_STATUS } from 'stream-chat';

import { useComponentContext, useTranslationContext } from '../../../context';
import { GlobalModal } from '../../Modal';
import {
  TRANSCRIPT_CHARACTER_LIMIT,
  VOICE_RECORDING_TRANSCRIPT_CLASS_NAME,
} from './constants';
import { VoiceRecordingTranscriptViewer } from './VoiceRecordingTranscriptViewer';
import type { VoiceRecordingTranscriptProps } from './types';
import { truncateTranscript } from './utils';
import { VoiceRecordingTranscriptHeader } from './VoiceRecordingTranscriptHeader';
import { VoiceRecordingTranscriptLanguage } from './VoiceRecordingTranscriptLanguage';
import { VoiceRecordingTranscriptStatus } from './VoiceRecordingTranscriptStatus';

const rootClassName = VOICE_RECORDING_TRANSCRIPT_CLASS_NAME;

export const VoiceRecordingTranscript = ({
  attachment,
  characterLimit = TRANSCRIPT_CHARACTER_LIMIT,
  FullTranscript = VoiceRecordingTranscriptViewer,
  Header = VoiceRecordingTranscriptHeader,
  Language = VoiceRecordingTranscriptLanguage,
  showLanguage = false,
  Status = VoiceRecordingTranscriptStatus,
}: VoiceRecordingTranscriptProps) => {
  const { t } = useTranslationContext();
  const { Modal = GlobalModal } = useComponentContext();

  const [isFullTranscriptOpen, setIsFullTranscriptOpen] = useState(false);

  const { languages, text } = attachment.voice_transcript ?? {};
  const transcriptText = text ?? '';
  const transcriptStatus = getVoiceTranscriptStatus({ attachment });
  const transcript = useMemo(
    () => truncateTranscript(transcriptText, characterLimit),
    [characterLimit, transcriptText],
  );
  const languageCodes = useMemo(
    () => (showLanguage && languages ? languages.map(({ code }) => code) : []),
    [languages, showLanguage],
  );

  const openFullTranscript = useCallback(() => setIsFullTranscriptOpen(true), []);
  const closeFullTranscript = useCallback(() => setIsFullTranscriptOpen(false), []);

  if (
    transcriptStatus === VOICE_TRANSCRIPT_STATUS.Unavailable ||
    transcriptStatus === VOICE_TRANSCRIPT_STATUS.NoSpeech
  ) {
    return (
      <div className={rootClassName} data-testid='voice-recording-transcript'>
        <Status status={transcriptStatus} />
      </div>
    );
  }

  if (transcriptStatus !== VOICE_TRANSCRIPT_STATUS.Transcribed) return null;

  return (
    <div className={rootClassName} data-testid='voice-recording-transcript'>
      <Header />
      <p className={`${rootClassName}__text`}>{transcript.text}</p>
      {languageCodes.length > 0 && <Language languageCodes={languageCodes} />}
      {transcript.isTruncated && (
        <button
          aria-haspopup='dialog'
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
      {isFullTranscriptOpen && (
        <Modal onClose={closeFullTranscript} open>
          <FullTranscript
            Language={Language}
            languageCodes={languageCodes}
            text={transcriptText.trim()}
          />
        </Modal>
      )}
    </div>
  );
};
