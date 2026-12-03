import { useCallback } from 'react';
import { getScheduledMessageErrorReason, ScheduledMessageErrorReason } from 'stream-chat';
import type { ScheduledMessageSubmitResult } from 'stream-chat';

import { useTranslationContext } from '../../../context';
import { useMessagePaginator } from '../../../hooks/useMessagePaginator';
import { useMessageComposerController } from '../../MessageComposer/hooks/useMessageComposerController';
import { useNotificationApi } from '../../Notifications';
import {
  SCHEDULED_MESSAGE_NOTIFICATION_TYPE,
  SCHEDULED_MESSAGES_EMITTER,
} from '../constants';

export const useScheduleComposition = () => {
  const { t } = useTranslationContext();
  const { addNotification } = useNotificationApi();
  const messageComposer = useMessageComposerController();
  const messagePaginator = useMessagePaginator();

  const scheduleMessage = useCallback(
    async (scheduledAt: Date): Promise<ScheduledMessageSubmitResult> => {
      const messageId = messageComposer.id;
      const result = await messageComposer.scheduleMessage(scheduledAt);
      const { error, status } = result;

      if (status === 'sent') {
        addNotification({
          actions: [
            {
              handler: () => {
                void messagePaginator.jumpToMessage(messageId);
              },
              label: t('scheduledMessages.view', 'View'),
            },
          ],
          emitter: SCHEDULED_MESSAGES_EMITTER,
          message: t('scheduledMessages.scheduledMessageSent', 'Scheduled message sent'),
          severity: 'success',
          type: SCHEDULED_MESSAGE_NOTIFICATION_TYPE.sentNow,
        });
      }

      if (getScheduledMessageErrorReason(error) === ScheduledMessageErrorReason.IdTaken) {
        messageComposer.refreshId();
      }

      return result;
    },
    [addNotification, messageComposer, messagePaginator, t],
  );

  const scheduleComposition = { scheduleMessage };
  return scheduleComposition;
};
