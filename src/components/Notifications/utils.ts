import type { Notification } from 'stream-chat';

import type { AriaLivePriority } from '../Accessibility/useAriaLiveAnnouncer';

export const getNotificationAriaLivePriority = (
  notification: Notification,
): AriaLivePriority => {
  const ariaLive = notification.metadata?.ariaLive;

  if (ariaLive === 'assertive' || ariaLive === 'polite') return ariaLive;

  const priority: AriaLivePriority =
    notification.severity === 'error' ? 'assertive' : 'polite';
  return priority;
};
