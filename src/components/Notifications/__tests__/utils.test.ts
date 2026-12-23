import { fromPartial } from '@total-typescript/shoehorn';
import type { Notification } from 'stream-chat';

import { getNotificationAriaLivePriority } from '../utils';

describe('getNotificationAriaLivePriority', () => {
  it.each([
    { expected: 'assertive', severity: 'error' },
    { expected: 'polite', severity: 'warning' },
    { expected: 'polite', severity: undefined },
    { ariaLive: 'assertive', expected: 'assertive', severity: 'success' },
    { ariaLive: 'polite', expected: 'polite', severity: 'error' },
    { ariaLive: 'off', expected: 'assertive', severity: 'error' },
  ])(
    'is $expected for severity $severity with metadata.ariaLive $ariaLive',
    ({ ariaLive, expected, severity }) => {
      const notification = fromPartial<Notification>({
        metadata: { ariaLive },
        severity,
      });

      expect(getNotificationAriaLivePriority(notification)).toBe(expected);
    },
  );
});
