import { useEffect, useRef } from 'react';
import type { Notification } from 'stream-chat';

import { useAnnouncementQueue } from './scheduling';
import { useAriaLiveAnnouncer } from './useAriaLiveAnnouncer';
import { useNotifications } from '../Notifications';
import { getNotificationAriaLivePriority } from '../Notifications/utils';
import { useTranslationContext } from '../../context';
import type { StreamTFunction } from '../../i18n/types';

export type NotificationAnnouncementBuilderParams = {
  defaultMessage: string;
  notification: Notification;
  translatedMessage: string;
};

export type NotificationAnnouncementBuilder = (
  params: NotificationAnnouncementBuilderParams,
) => string;
export type NotificationAnnouncementFilter = (notification: Notification) => boolean;

const getDefaultAnnouncementMessage = (
  t: StreamTFunction,
  notification: Notification,
  message: string,
) => {
  switch (notification.severity) {
    case 'error':
      return t(
        'a11y.notificationAnnouncements.error.ariaLabel',
        'Error notification: {{ message }}',
        { message },
      );
    case 'info':
      return t(
        'a11y.notificationAnnouncements.info.ariaLabel',
        'Info notification: {{ message }}',
        { message },
      );
    case 'success':
      return t(
        'a11y.notificationAnnouncements.success.ariaLabel',
        'Success notification: {{ message }}',
        { message },
      );
    case 'warning':
      return t(
        'a11y.notificationAnnouncements.warning.ariaLabel',
        'Warning notification: {{ message }}',
        { message },
      );
    default:
      return t(
        'a11y.notificationAnnouncements.notification.ariaLabel',
        'Notification: {{ message }}',
        { message },
      );
  }
};

export type NotificationAnnouncerProps = {
  buildNotificationAnnouncement?: NotificationAnnouncementBuilder;
  notificationFilter?: NotificationAnnouncementFilter;
};

const defaultBuildNotificationAnnouncement: NotificationAnnouncementBuilder = ({
  defaultMessage,
}) => defaultMessage;
const defaultNotificationFilter: NotificationAnnouncementFilter = () => true;

/**
 * Announces new notifications to assistive technology through {@link useAriaLiveAnnouncer}, paced
 * by {@link useAnnouncementQueue}. It renders no live region of its own, so it announces nothing
 * outside an `AriaLiveAnnouncerProvider` (which `Chat` mounts).
 */
export const NotificationAnnouncer = ({
  buildNotificationAnnouncement = defaultBuildNotificationAnnouncement,
  notificationFilter = defaultNotificationFilter,
}: NotificationAnnouncerProps) => {
  const { t } = useTranslationContext();
  const notifications = useNotifications();
  const announce = useAriaLiveAnnouncer();
  const { enqueue } = useAnnouncementQueue(announce);

  const initializedRef = useRef(false);
  const seenNotificationIdsRef = useRef(new Set<string>());

  useEffect(() => {
    const visibleNotificationIds = new Set(notifications.map(({ id }) => id));

    seenNotificationIdsRef.current.forEach((id) => {
      if (!visibleNotificationIds.has(id)) {
        seenNotificationIdsRef.current.delete(id);
      }
    });

    // Do not announce notifications already present on first render.
    if (!initializedRef.current) {
      notifications.forEach(({ id }) => seenNotificationIdsRef.current.add(id));
      initializedRef.current = true;
      return;
    }

    notifications.forEach((notification) => {
      if (seenNotificationIdsRef.current.has(notification.id)) return;

      seenNotificationIdsRef.current.add(notification.id);
      if (!notificationFilter(notification)) return;

      const message = t('translationBuilderTopic.notification', {
        notification,
        value: notification.message,
      });

      if (!message) return;

      const defaultMessage = getDefaultAnnouncementMessage(t, notification, message);
      const announcementMessage = buildNotificationAnnouncement({
        defaultMessage,
        notification,
        translatedMessage: message,
      });

      if (!announcementMessage) return;

      enqueue({
        message: announcementMessage,
        priority: getNotificationAriaLivePriority(notification),
      });
    });
  }, [buildNotificationAnnouncement, enqueue, notificationFilter, notifications, t]);

  return null;
};
