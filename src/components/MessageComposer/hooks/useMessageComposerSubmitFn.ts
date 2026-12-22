import { useCallback } from 'react';
import type { MessageComposerSubmitResult } from 'stream-chat';

import { isOwnMessageWindowExpired } from '../../Message/utils';
import { useNotifyMessageWindowExpired } from '../../Message/useNotifyMessageWindowExpired';
import { isFailedScheduledMessage } from '../../ScheduledMessages/utils';
import { useMessageComposerController } from './useMessageComposerController';

const WINDOW_EXPIRED_RESULT: MessageComposerSubmitResult = 'nothing-to-send';

/**
 * Submits the composer: saves the edit while a message or a scheduled message is being edited, and
 * sends a new message otherwise. A failed scheduled message loaded to be scheduled again is sent
 * now, and the SDK then deletes the failed original. The choice is made when the callback runs.
 *
 * An edit of the user's own message is not sent once the channel type's `message_edit_window` has
 * passed, as the server would reject it: a notification says so, and the composer keeps the edit, as
 * for any `'nothing-to-send'` result. An edit opened inside the window can be submitted after it.
 *
 * It opens no dialog. The default composer opens the schedule dialog for a failed scheduled message
 * instead, through its own wrapper around this hook.
 *
 * @returns Submit callback, stable while the composer is the same.
 */
export const useMessageComposerSubmitFn = () => {
  const messageComposer = useMessageComposerController();
  const notifyMessageWindowExpired = useNotifyMessageWindowExpired('MessageComposer');

  return useCallback(() => {
    const { editedMessage, editedScheduledMessage } = messageComposer;
    if (editedScheduledMessage && !isFailedScheduledMessage(editedScheduledMessage)) {
      return messageComposer.updateScheduledMessage();
    }
    if (!editedMessage) return messageComposer.send();

    if (isOwnMessageWindowExpired(messageComposer.channel, editedMessage, 'edit')) {
      notifyMessageWindowExpired(editedMessage, 'edit');
      return Promise.resolve(WINDOW_EXPIRED_RESULT);
    }
    return messageComposer.update();
  }, [messageComposer, notifyMessageWindowExpired]);
};
