import React from 'react';
import type { PropsWithChildren } from 'react';
import { renderHook } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';

import { useChatContext } from '../../../../context';
import { useStateStore } from '../../../../store';
import { useSystemNotifications } from '../useSystemNotifications';
import { NotificationConfigurationProvider } from '../../NotificationConfigurationContext';
import type { NotificationDisplayFilter } from '../../NotificationConfigurationContext';

import type { Notification } from 'stream-chat';

vi.mock('../../../../context', () => ({
  useChatContext: vi.fn(),
}));

vi.mock('../../../../store', () => ({
  useStateStore: vi.fn(),
}));

const mockedUseChatContext = vi.mocked(useChatContext);
const mockedUseStateStore = vi.mocked(useStateStore);

const withDisplayFilter = (displayFilter: NotificationDisplayFilter) => {
  const DisplayFilterProvider = ({ children }: PropsWithChildren) =>
    React.createElement(NotificationConfigurationProvider, { displayFilter }, children);
  return DisplayFilterProvider;
};

const baseNotification = (overrides: Partial<Notification>): Notification =>
  fromPartial<Notification>({
    createdAt: 1,
    id: 'n1',
    message: 'msg',
    origin: { emitter: 't' },
    ...overrides,
  });

describe('useSystemNotifications', () => {
  beforeEach(() => {
    mockedUseChatContext.mockReturnValue(
      fromPartial({
        client: {
          notifications: { store: {} },
        },
      }),
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('returns only notifications with the system tag', () => {
    const sys = baseNotification({ id: 'sys', tags: ['system'] });
    const other = baseNotification({ id: 'other', tags: ['target:channel'] });

    mockedUseStateStore.mockImplementation((_store, selector) =>
      selector(fromPartial({ notifications: [sys, other] })),
    );

    const { result } = renderHook(() => useSystemNotifications());

    expect(result.current).toEqual([sys]);
  });

  it('applies optional filter after system tag', () => {
    const a = baseNotification({ id: 'a', severity: 'error', tags: ['system'] });
    const b = baseNotification({ id: 'b', severity: 'info', tags: ['system'] });

    mockedUseStateStore.mockImplementation((_store, selector) =>
      selector(fromPartial({ notifications: [a, b] })),
    );

    const { result } = renderHook(() =>
      useSystemNotifications({
        filter: (n) => n.severity === 'error',
      }),
    );

    expect(result.current).toEqual([a]);
  });

  it('applies the display filter before the optional filter when applyDisplayFilter is set', () => {
    const a = baseNotification({ id: 'a', tags: ['system'] });
    const b = baseNotification({ id: 'b', tags: ['system'] });

    mockedUseStateStore.mockImplementation((_store, selector) =>
      selector(fromPartial({ notifications: [a, b] })),
    );

    const filter = vi.fn(() => true);

    const { result } = renderHook(
      () => useSystemNotifications({ applyDisplayFilter: true, filter }),
      { wrapper: withDisplayFilter(({ notification }) => notification.id !== 'a') },
    );

    expect(result.current).toEqual([b]);
    expect(filter).toHaveBeenCalledWith(b);
    expect(filter).not.toHaveBeenCalledWith(a);
  });

  it('passes the display filter only system notifications, with no panel', () => {
    const sys = baseNotification({ id: 'sys', tags: ['system'] });
    const other = baseNotification({ id: 'other', tags: ['target:channel'] });
    const displayFilter = vi.fn(() => true);
    const filter = vi.fn(() => true);

    mockedUseStateStore.mockImplementation((_store, selector) =>
      selector(fromPartial({ notifications: [sys, other] })),
    );

    renderHook(() => useSystemNotifications({ applyDisplayFilter: true, filter }), {
      wrapper: withDisplayFilter(displayFilter),
    });

    expect(displayFilter).toHaveBeenCalledWith({ filter, notification: sys });
    expect(displayFilter).not.toHaveBeenCalledWith(
      expect.objectContaining({ notification: other }),
    );
  });

  it('ignores the display filter by default', () => {
    const sys = baseNotification({ id: 'sys', tags: ['system'] });
    const displayFilter = vi.fn(() => false);

    mockedUseStateStore.mockImplementation((_store, selector) =>
      selector(fromPartial({ notifications: [sys] })),
    );

    const { result } = renderHook(() => useSystemNotifications(), {
      wrapper: withDisplayFilter(displayFilter),
    });

    expect(result.current).toEqual([sys]);
    expect(displayFilter).not.toHaveBeenCalled();
  });
});
