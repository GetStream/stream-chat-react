import React from 'react';
import { act, render, screen } from '@testing-library/react';

import { AriaLiveAnnouncerProvider } from '../AriaLiveAnnouncerProvider';
import { AriaLiveOutlet } from '../AriaLiveOutlet';
import {
  type NotificationAnnouncementBuilder,
  type NotificationAnnouncementFilter,
  NotificationAnnouncer,
} from '../NotificationAnnouncer';
import { useNotifications } from '../../Notifications/hooks/useNotifications';
import { TranslationProvider } from '../../../context';
import { mockTranslationContextValue } from 'mock-builders';

import type { Notification } from 'stream-chat';
import { mockT } from '../../../mock-builders/translator';

vi.mock('../../Notifications/hooks/useNotifications', () => ({
  useNotifications: vi.fn(),
}));

const mockedUseNotifications = vi.mocked(useNotifications);

const notificationBase: Notification = {
  createdAt: Date.now(),
  id: 'notification-id',
  message: 'Notification message',
  origin: { emitter: 'test' },
  severity: 'info',
};

const mockTranslation = mockT;

type RenderNotificationAnnouncerProps = {
  buildNotificationAnnouncement?: NotificationAnnouncementBuilder;
  notificationFilter?: NotificationAnnouncementFilter;
};

// The announcer renders no region of its own, so the tree provides an AriaLiveAnnouncerProvider
// and an AriaLiveOutlet (the live region).
const notificationAnnouncerTree = (props: RenderNotificationAnnouncerProps = {}) => (
  <TranslationProvider value={mockTranslationContextValue({ t: mockTranslation })}>
    <AriaLiveAnnouncerProvider>
      <NotificationAnnouncer {...props} />
      <AriaLiveOutlet />
    </AriaLiveAnnouncerProvider>
  </TranslationProvider>
);

const renderNotificationAnnouncer = (props: RenderNotificationAnnouncerProps = {}) =>
  render(notificationAnnouncerTree(props));

describe('NotificationAnnouncer', () => {
  let currentNotifications: Notification[];

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    currentNotifications = [];
    mockedUseNotifications.mockImplementation(() => currentNotifications);
  });

  afterEach(() => {
    vi.useRealTimers();
    mockedUseNotifications.mockReset();
  });

  it('consumes notifications without passing a filter', () => {
    renderNotificationAnnouncer();

    expect(mockedUseNotifications).toHaveBeenCalledWith();
  });

  it('announces system-tagged notifications in the polite live region', () => {
    const { rerender } = renderNotificationAnnouncer();

    currentNotifications = [
      {
        ...notificationBase,
        id: 'system-1',
        message: 'Waiting for network...',
        tags: ['system'],
      },
    ];

    rerender(notificationAnnouncerTree());

    act(() => {
      vi.advanceTimersByTime(60);
    });

    expect(screen.getByRole('status')).toHaveTextContent(
      'Info notification: Waiting for network...',
    );
  });

  it('announces error notifications in the assertive live region', () => {
    const { rerender } = renderNotificationAnnouncer();

    currentNotifications = [
      {
        ...notificationBase,
        id: 'error-1',
        message: 'Request failed',
        severity: 'error',
      },
    ];

    rerender(notificationAnnouncerTree());

    act(() => {
      vi.advanceTimersByTime(60);
    });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Error notification: Request failed',
    );
  });

  it('does not announce notifications already present on mount', () => {
    currentNotifications = [
      {
        ...notificationBase,
        id: 'existing-1',
        message: 'Existing notification',
      },
    ];

    renderNotificationAnnouncer();

    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(screen.getByRole('status')).not.toHaveTextContent(
      'Info notification: Existing notification',
    );
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
  });

  it('allows customizing announcement message building', () => {
    const buildNotificationAnnouncement = vi
      .fn<NotificationAnnouncementBuilder>()
      .mockImplementation(({ notification, translatedMessage }) => {
        if (notification.severity === 'error') {
          return `Custom error announcement: ${translatedMessage}`;
        }

        return `Custom notification: ${translatedMessage}`;
      });
    const { rerender } = renderNotificationAnnouncer({ buildNotificationAnnouncement });

    currentNotifications = [
      {
        ...notificationBase,
        id: 'custom-1',
        message: 'Custom message',
      },
    ];

    rerender(notificationAnnouncerTree({ buildNotificationAnnouncement }));

    act(() => {
      vi.advanceTimersByTime(60);
    });

    expect(buildNotificationAnnouncement).toHaveBeenCalledWith({
      defaultMessage: 'Info notification: Custom message',
      notification: expect.objectContaining({ id: 'custom-1' }),
      translatedMessage: 'Custom message',
    });
    expect(screen.getByRole('status')).toHaveTextContent(
      'Custom notification: Custom message',
    );
  });

  it('allows filtering notifications before announcement', () => {
    const notificationFilter = vi
      .fn<NotificationAnnouncementFilter>()
      .mockImplementation((notification) => notification.severity === 'error');
    const { rerender } = renderNotificationAnnouncer({ notificationFilter });

    currentNotifications = [
      {
        ...notificationBase,
        id: 'info-1',
        message: 'Informational message',
        severity: 'info',
      },
      {
        ...notificationBase,
        id: 'error-2',
        message: 'Error message',
        severity: 'error',
      },
    ];

    rerender(notificationAnnouncerTree({ notificationFilter }));

    act(() => {
      vi.advanceTimersByTime(60);
    });

    expect(notificationFilter).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'info-1' }),
    );
    expect(notificationFilter).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'error-2' }),
    );
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Error notification: Error message',
    );
  });

  it('announces in the assertive region when metadata.ariaLive is assertive', () => {
    const { rerender } = renderNotificationAnnouncer();

    currentNotifications = [
      {
        ...notificationBase,
        id: 'poll-sent',
        message: 'Poll sent',
        metadata: { ariaLive: 'assertive' },
        severity: 'success',
      },
    ];

    rerender(notificationAnnouncerTree());

    act(() => {
      vi.advanceTimersByTime(60);
    });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Success notification: Poll sent',
    );
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('announces an error in the polite region when metadata.ariaLive is polite', () => {
    const { rerender } = renderNotificationAnnouncer();

    currentNotifications = [
      {
        ...notificationBase,
        id: 'polite-error',
        message: 'Request failed',
        metadata: { ariaLive: 'polite' },
        severity: 'error',
      },
    ];

    rerender(notificationAnnouncerTree());

    act(() => {
      vi.advanceTimersByTime(60);
    });

    expect(screen.getByRole('status')).toHaveTextContent(
      'Error notification: Request failed',
    );
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
  });

  it.each([
    ['error', 'a11y.notificationAnnouncements.error.ariaLabel', 'alert'],
    ['info', 'a11y.notificationAnnouncements.info.ariaLabel', 'status'],
    ['success', 'a11y.notificationAnnouncements.success.ariaLabel', 'status'],
    ['warning', 'a11y.notificationAnnouncements.warning.ariaLabel', 'status'],
    ['loading', 'a11y.notificationAnnouncements.notification.ariaLabel', 'status'],
  ] as const)(
    'translates the prefix of a %s notification',
    (severity, translationKey, regionRole) => {
      const translate = ((key: string, ...rest: unknown[]) =>
        key === translationKey
          ? mockT(key, 'Übersetzt: {{ message }}', rest[1] as Record<string, unknown>)
          : (mockT as (...args: unknown[]) => string)(key, ...rest)) as typeof mockT;
      const buildNotificationAnnouncement = vi
        .fn<NotificationAnnouncementBuilder>()
        .mockImplementation(({ defaultMessage }) => defaultMessage);
      const translatedTree = () => (
        <TranslationProvider value={mockTranslationContextValue({ t: translate })}>
          <AriaLiveAnnouncerProvider>
            <NotificationAnnouncer
              buildNotificationAnnouncement={buildNotificationAnnouncement}
            />
            <AriaLiveOutlet />
          </AriaLiveAnnouncerProvider>
        </TranslationProvider>
      );
      const { rerender } = render(translatedTree());

      currentNotifications = [
        {
          ...notificationBase,
          id: `translated-${severity}`,
          message: 'Request failed',
          severity,
        },
      ];

      rerender(translatedTree());

      act(() => {
        vi.advanceTimersByTime(60);
      });

      expect(buildNotificationAnnouncement).toHaveBeenCalledWith(
        expect.objectContaining({ defaultMessage: 'Übersetzt: Request failed' }),
      );
      expect(screen.getByRole(regionRole)).toHaveTextContent('Übersetzt: Request failed');
    },
  );

  it.each([
    ['info', 'Info notification: Synced'],
    ['success', 'Success notification: Synced'],
    ['warning', 'Warning notification: Synced'],
  ])('keeps the English prefix for a %s notification', (severity, expectedMessage) => {
    const { rerender } = renderNotificationAnnouncer();

    currentNotifications = [
      { ...notificationBase, id: `known-${severity}`, message: 'Synced', severity },
    ];

    rerender(notificationAnnouncerTree());

    act(() => {
      vi.advanceTimersByTime(60);
    });

    expect(screen.getByRole('status')).toHaveTextContent(expectedMessage);
  });

  it('uses the generic prefix for a severity without its own wording, such as loading', () => {
    const { rerender } = renderNotificationAnnouncer();

    currentNotifications = [
      {
        ...notificationBase,
        id: 'loading-1',
        message: 'Waiting for network...',
        severity: 'loading',
      },
    ];

    rerender(notificationAnnouncerTree());

    act(() => {
      vi.advanceTimersByTime(60);
    });

    expect(screen.getByRole('status')).toHaveTextContent(
      'Notification: Waiting for network...',
    );
    expect(screen.getByRole('status')).not.toHaveTextContent('Loading notification');
  });

  it('uses the generic prefix without a severity', () => {
    const { rerender } = renderNotificationAnnouncer();

    currentNotifications = [
      {
        ...notificationBase,
        id: 'no-severity',
        message: 'Saved',
        severity: undefined,
      },
    ];

    rerender(notificationAnnouncerTree());

    act(() => {
      vi.advanceTimersByTime(60);
    });

    expect(screen.getByRole('status')).toHaveTextContent('Notification: Saved');
  });
});
