import { nsToDate } from 'stream-chat';
import type { LocalMessage, LocalScheduledMessage } from 'stream-chat';

import { useChatContext, useTranslationContext } from '../../../context';
import type { ScheduleTimeDialogProps } from '../ScheduleTimeDialog';
import { getChannelByCid, isFailedScheduledMessage } from '../utils';

export type UseRescheduleDialogPropsParams = {
  previewMessage: LocalMessage;
  scheduledMessage: LocalScheduledMessage;
};

/**
 * `ScheduleTimeDialog` props that pick a new send time for a scheduled message. A pending one keeps
 * its message and gets the new time. stream-chat schedules a failed one again as a new message and
 * deletes the failed one once the new one is scheduled. The caller adds `channel` and `close`.
 */
export const useRescheduleDialogProps = ({
  previewMessage,
  scheduledMessage,
}: UseRescheduleDialogPropsParams): Omit<
  ScheduleTimeDialogProps,
  'channel' | 'close'
> => {
  const { t } = useTranslationContext();
  const { client } = useChatContext();
  const sendTime = nsToDate(scheduledMessage.scheduled_at);
  const getChannel = () => getChannelByCid(client, scheduledMessage.cid);
  const title = t('scheduledMessages.rescheduleMessage', 'Reschedule message');
  const errorMessage = t(
    'scheduledMessages.couldntRescheduleTheMessageTryAgain',
    "Couldn't reschedule the message. Try again",
  );
  // a failure keeps the dialog open, showing it
  const submit = async (scheduledAt: Date) => {
    await getChannel().messageOperations.rescheduleScheduledMessage(
      scheduledMessage,
      scheduledAt,
    );
  };

  if (isFailedScheduledMessage(scheduledMessage)) {
    return { errorMessage, previewMessage, submit, title };
  }

  return {
    errorMessage,
    initialScheduledAt: sendTime,
    previewLabel: t('scheduledMessages.scheduledForTime', 'Scheduled for {{ time }}', {
      time: t('timestamp.ScheduledMessageSendTime', { timestamp: sendTime }),
    }),
    previewMessage,
    submit,
    submitLabel: t('scheduledMessages.save', 'Save'),
    title,
    tooSoonMessage: t(
      'scheduledMessages.pickALaterTimeEditingCantSend',
      "Pick a later time. Editing can't send a message right away.",
    ),
  };
};
