import { useCallback } from 'react';

import { useNearestDialogManagerContext, useTranslationContext } from '../../../context';
import { useMessageComposerController } from '../../MessageComposer/hooks/useMessageComposerController';
import { useMessageComposerSubmitFn } from '../../MessageComposer/hooks/useMessageComposerSubmitFn';
import { useNotificationApi } from '../../Notifications';
import {
  SCHEDULED_MESSAGE_NOTIFICATION_TYPE,
  SCHEDULED_MESSAGES_EMITTER,
} from '../constants';
import {
  getScheduleDialogId,
  isFailedScheduledMessage,
  isScheduledMessageEditSaved,
} from '../utils';

/**
 * The default composer's submit: while a failed scheduled message is loaded to be scheduled again,
 * it opens the schedule dialog to pick a new time; otherwise it submits through
 * {@link useMessageComposerSubmitFn}. Used by the default send button and the textarea's Enter key,
 * so both do the same.
 *
 * The dialog is this SDK's design, so it lives here rather than in `useMessageComposerSubmitFn`:
 * a composer of its own submits a failed scheduled message as the SDK does, by sending it now. The
 * same goes for the "Scheduled message saved" notification raised after an edit is saved.
 *
 * @internal
 */
export const useSubmitOrScheduleAgain = () => {
  const { t } = useTranslationContext();
  const { addNotification } = useNotificationApi();

  const messageComposer = useMessageComposerController();
  const { dialogManager } = useNearestDialogManagerContext() ?? {};
  const submit = useMessageComposerSubmitFn();

  return useCallback(async () => {
    const { editedScheduledMessage } = messageComposer;
    if (
      dialogManager &&
      editedScheduledMessage &&
      isFailedScheduledMessage(editedScheduledMessage)
    ) {
      dialogManager.open({ id: getScheduleDialogId(messageComposer) });
      return;
    }

    const submitResult = await submit();

    if (isScheduledMessageEditSaved(submitResult)) {
      addNotification({
        emitter: SCHEDULED_MESSAGES_EMITTER,
        message: t('scheduledMessages.scheduledMessageSaved', 'Scheduled message saved'),
        severity: 'success',
        type: SCHEDULED_MESSAGE_NOTIFICATION_TYPE.updateSucceeded,
      });
    }

    return submitResult;
  }, [addNotification, dialogManager, messageComposer, submit, t]);
};
