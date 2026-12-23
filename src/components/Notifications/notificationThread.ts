import type { Notification } from 'stream-chat';
import {
  getNotificationTargetPanels,
  isNotificationForPanel,
  type NotificationTargetPanel,
} from './notificationTarget';

type ReceivingList = {
  openThreadIds: string[];
  panel: NotificationTargetPanel;
  fallbackPanel?: NotificationTargetPanel;
  threadId?: string;
};

const getTargetThreadId = (notification: Notification) => {
  if (!getNotificationTargetPanels(notification).includes('thread')) return undefined;

  const { composer, thread } = (notification.origin.context ?? {}) as {
    composer?: { threadId?: string | null };
    thread?: { id?: string };
  };

  return composer?.threadId ?? thread?.id;
};

export const isNotificationForList = (
  notification: Notification,
  { fallbackPanel, openThreadIds, panel, threadId }: ReceivingList,
) => {
  const isForPanel = isNotificationForPanel(notification, panel, { fallbackPanel });
  const targetThreadId = getTargetThreadId(notification);
  if (!targetThreadId) return isForPanel;

  const isForOtherThread = !!threadId && threadId !== targetThreadId;
  if (panel === 'thread') return isForPanel && !isForOtherThread;

  const isForClosedThread = !openThreadIds.includes(targetThreadId);
  if (panel === 'channel') return isForPanel || isForClosedThread;

  return isForPanel;
};
