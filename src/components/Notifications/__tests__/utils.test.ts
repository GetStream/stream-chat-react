import type { Notification } from 'stream-chat';

import { getNotificationAriaLivePriority } from '../utils';

const notificationBase: Notification = {
  createdAt: Date.now(),
  id: 'notification-id',
  message: 'Notification message',
  origin: { emitter: 'test' },
  severity: 'info',
};

describe('getNotificationAriaLivePriority', () => {
  it('is assertive for an error notification', () => {
    expect(
      getNotificationAriaLivePriority({ ...notificationBase, severity: 'error' }),
    ).toBe('assertive');
  });

  it.each(['info', 'loading', 'success', 'warning', 'custom'])(
    'is polite for a %s notification',
    (severity) => {
      expect(getNotificationAriaLivePriority({ ...notificationBase, severity })).toBe(
        'polite',
      );
    },
  );

  it('is polite for a notification without a severity', () => {
    expect(
      getNotificationAriaLivePriority({ ...notificationBase, severity: undefined }),
    ).toBe('polite');
  });

  it('lets metadata.ariaLive assertive override a polite severity', () => {
    expect(
      getNotificationAriaLivePriority({
        ...notificationBase,
        metadata: { ariaLive: 'assertive' },
        severity: 'success',
      }),
    ).toBe('assertive');
  });

  it('lets metadata.ariaLive polite override the error severity', () => {
    expect(
      getNotificationAriaLivePriority({
        ...notificationBase,
        metadata: { ariaLive: 'polite' },
        severity: 'error',
      }),
    ).toBe('polite');
  });

  it('ignores a metadata.ariaLive value that is not a live priority', () => {
    expect(
      getNotificationAriaLivePriority({
        ...notificationBase,
        metadata: { ariaLive: 'off' },
        severity: 'error',
      }),
    ).toBe('assertive');
  });
});
