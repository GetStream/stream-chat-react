import { useCallback } from 'react';
import { useChatContext } from '../../../context';
import { useStateStore } from '../../../store';
import { useThreadContext } from '../../Threads/ThreadContext';
import type { Notification, NotificationManagerState } from 'stream-chat';
import { useNotificationConfigurationContext } from '../NotificationConfigurationContext';
import { isNotificationForList } from '../notificationThread';
import { getOpenThreads, type OpenThreadsState } from '../openThreads';
import { useHoldThreadOpen } from './useHoldThreadOpen';

import type { NotificationTargetPanel } from '../notificationTarget';

export type UseNotificationsFilter = (notification: Notification) => boolean;

export type UseNotificationsOptions = {
  /** Applies the Chat-level display filter after panel routing and before `filter`. */
  applyDisplayFilter?: boolean;
  /** Keeps only the notifications that pass it, e.g. by `origin.emitter` or `metadata`. */
  filter?: UseNotificationsFilter;
  /**
   * Keeps only notifications targeted at this panel. A `thread` panel inside a `Thread` skips those of
   * other threads, and a `channel` panel also keeps those of threads that are no longer open.
   */
  panel?: NotificationTargetPanel;
  /** Panel assumed for notifications that name none. Defaults to `channel`. */
  fallbackPanel?: NotificationTargetPanel;
};

const openThreadIdsSelector = ({ openThreadIds }: OpenThreadsState) => ({
  openThreadIds,
});

/**
 * Subscribes to `client.notifications.store` and returns the notifications that pass the options.
 *
 * @param options - Panel routing and filters. Returns every notification when omitted.
 */
export const useNotifications = (options?: UseNotificationsOptions): Notification[] => {
  const { client } = useChatContext();
  const { displayFilter } = useNotificationConfigurationContext();
  const thread = useThreadContext();
  const { applyDisplayFilter, fallbackPanel, filter, panel } = options ?? {};
  const threadId = panel === 'thread' ? thread?.id : undefined;
  const { openThreadIds } = useStateStore(getOpenThreads(client), openThreadIdsSelector);
  const selector = useCallback(
    (state: NotificationManagerState) => {
      const notifications = state.notifications;
      return {
        notifications: notifications.filter((notification) => {
          if (
            panel &&
            !isNotificationForList(notification, {
              fallbackPanel,
              openThreadIds,
              panel,
              threadId,
            })
          ) {
            return false;
          }

          if (
            applyDisplayFilter &&
            !displayFilter({
              fallbackPanel,
              filter,
              notification,
              panel,
            })
          ) {
            return false;
          }

          return filter ? filter(notification) : true;
        }),
      };
    },
    [
      applyDisplayFilter,
      displayFilter,
      fallbackPanel,
      filter,
      openThreadIds,
      panel,
      threadId,
    ],
  );

  const { notifications } = useStateStore(client.notifications.store, selector);

  useHoldThreadOpen(threadId);

  return notifications;
};
