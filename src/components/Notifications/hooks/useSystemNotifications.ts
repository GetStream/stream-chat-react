import { useCallback } from 'react';

import type { Notification, NotificationManagerState } from 'stream-chat';

import { useChatContext } from '../../../context';
import { useStateStore } from '../../../store';
import { useNotificationConfigurationContext } from '../NotificationConfigurationContext';

import { hasSystemNotificationTag } from './useNotificationApi';

export type UseSystemNotificationsFilter = (notification: Notification) => boolean;

export type UseSystemNotificationsOptions = {
  /**
   * Applies the Chat-level display filter after the built-in filter for system-tagged
   * notifications and before `filter`. The display filter gets no `panel`. Defaults to false.
   */
  applyDisplayFilter?: boolean;
  /** Applied after the built-in filter for system-tagged notifications. */
  filter?: UseSystemNotificationsFilter;
};

/**
 * Subscribes to `client.notifications` and returns the system banner notifications, which
 * `NotificationList` leaves out of its toasts.
 *
 * @param options.applyDisplayFilter - Applies the Chat-level display filter too.
 * @param options.filter - Narrows the system notifications further.
 */
export const useSystemNotifications = (
  options?: UseSystemNotificationsOptions,
): Notification[] => {
  const { client } = useChatContext();
  const { displayFilter } = useNotificationConfigurationContext();
  const { applyDisplayFilter, filter } = options ?? {};
  const selector = useCallback(
    (state: NotificationManagerState) => ({
      notifications: state.notifications.filter((notification) => {
        if (!hasSystemNotificationTag(notification)) return false;
        if (applyDisplayFilter && !displayFilter({ filter, notification })) return false;
        return filter ? filter(notification) : true;
      }),
    }),
    [applyDisplayFilter, displayFilter, filter],
  );

  const { notifications } = useStateStore(client.notifications.store, selector);

  return notifications;
};
