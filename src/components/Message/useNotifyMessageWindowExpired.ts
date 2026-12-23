import { useCallback } from 'react';
import type { LocalMessage } from 'stream-chat';

import { useTranslationContext } from '../../context';
import { useNotificationApi } from '../Notifications';
import type { OwnMessageWindowAction } from './utils';

/**
 * The notification shown instead of editing or deleting a message once the channel type's edit or
 * delete window (`message_edit_window` / `message_delete_window`) has passed: when Edit or Delete is
 * picked, when an edit is submitted, and when the server rejects a delete or a resent edit for that
 * reason (error code 142).
 *
 * @param emitter - The component that raises the notification.
 * @returns A callback that shows the notification for the given message and action.
 */
export const useNotifyMessageWindowExpired = (emitter: string) => {
  const { addNotification } = useNotificationApi();
  const { t } = useTranslationContext();

  return useCallback(
    (message: LocalMessage, action: OwnMessageWindowAction) =>
      addNotification({
        context: { message },
        emitter,
        message:
          action === 'edit'
            ? t('message.editWindowExpired.text', 'You can no longer edit this message')
            : t(
                'message.deleteWindowExpired.text',
                'You can no longer delete this message',
              ),
        severity: 'info',
        type: `validation:message:${action}:window-expired`,
      }),
    [addNotification, emitter, t],
  );
};
