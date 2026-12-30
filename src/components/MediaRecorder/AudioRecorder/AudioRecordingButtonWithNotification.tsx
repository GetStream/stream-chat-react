import { RecordingAttachmentType, RecordingPermission } from '../classes';
import { RecordingPermissionDeniedNotification as DefaultRecordingPermissionDeniedNotification } from '../RecordingPermissionDeniedNotification';
import type React from 'react';
import { forwardRef, useRef } from 'react';
import { useAttachmentManagerState } from '../../MessageComposer/hooks/useAttachmentManagerState';
import {
  useComponentContext,
  useComponentContextIcons,
  useMessageComposerContext,
  useTranslationContext,
} from '../../../context';
import { Callout, useDialogOnNearestManager } from '../../Dialog';
import { Button } from '../../Button';

const dialogId = 'recording-permission-denied-notification';

export const AudioRecordingButtonWithNotification = () => {
  const {
    RecordingPermissionDeniedNotification = DefaultRecordingPermissionDeniedNotification,
    StartRecordingAudioButton = DefaultStartRecordingAudioButton,
  } = useComponentContext();
  const { asyncMessagesMultiSendEnabled, recordingController } =
    useMessageComposerContext();
  const { attachments, isUploadEnabled } = useAttachmentManagerState();

  const { dialog, dialogManager } = useDialogOnNearestManager({ id: dialogId });

  const audioRecordingBtnRef = useRef<HTMLButtonElement | null>(null);
  const isRecording = !!recordingController.recordingState;
  const hasVoiceRecordingAttachment = attachments.some(
    (a) => a.type === RecordingAttachmentType.VOICE_RECORDING,
  );
  // A recording is sent as an uploaded file, so it cannot start while uploads are off.
  const canStartRecording =
    !isRecording &&
    isUploadEnabled &&
    (asyncMessagesMultiSendEnabled || !hasVoiceRecordingAttachment);

  return (
    <>
      <StartRecordingAudioButton
        disabled={!canStartRecording}
        onClick={() => {
          recordingController.recorder?.start();

          const recordingEnabled = !!(
            recordingController.recorder && navigator.mediaDevices
          );

          const shouldShowNotification =
            recordingEnabled && recordingController.permissionState === 'denied';
          if (shouldShowNotification) dialog.open();
        }}
        ref={audioRecordingBtnRef}
      />
      <Callout
        className='str-chat__recording-permission-denied-notification'
        dialogManagerId={dialogManager?.id}
        id={dialogId}
        onClose={dialog.close}
        placement={'top-start'}
        referenceElement={audioRecordingBtnRef.current}
      >
        <RecordingPermissionDeniedNotification permissionName={RecordingPermission.MIC} />
      </Callout>
    </>
  );
};

export type StartRecordingAudioButtonProps = React.ComponentProps<'button'>;

export const DefaultStartRecordingAudioButton = forwardRef<
  HTMLButtonElement,
  StartRecordingAudioButtonProps
>(function StartRecordingAudioButton(props, ref) {
  const { IconVoice } = useComponentContextIcons();
  const { t } = useTranslationContext();

  return (
    <Button
      appearance='ghost'
      aria-label={t(
        'mediaRecorder.audioRecordingButton.startRecordingAudio.ariaLabel',
        'Start recording audio',
      )}
      circular
      className='str-chat__start-recording-audio-button'
      data-testid='start-recording-audio-button'
      size='sm'
      variant='secondary'
      {...props}
      ref={ref}
    >
      <IconVoice />
    </Button>
  );
});
