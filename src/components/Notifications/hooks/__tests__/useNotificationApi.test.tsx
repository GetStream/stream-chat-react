import React from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import { StateStore } from '@stream-io/state-store';

import { GlobalModal } from '../../../Modal';
import { ThreadProvider } from '../../../Threads';
import { type AddNotificationParams, useNotificationApi } from '../useNotificationApi';
import {
  ChatProvider,
  ComponentProvider,
  ModalDialogManagerProvider,
} from '../../../../context';
import { mockChatContext } from '../../../../mock-builders';

import type { NotificationManagerState, Thread } from 'stream-chat';

describe('useNotificationApi', () => {
  it('targets the modal panel when a generated-id GlobalModal is open', async () => {
    const add = vi.fn();
    const store = new StateStore<NotificationManagerState>({ notifications: [] });
    const client = {
      notifications: {
        add,
        store,
      },
    };

    const wrapper = ({ children }: React.PropsWithChildren) => (
      <ChatProvider value={mockChatContext({ client })}>
        <ComponentProvider value={{ NotificationList: () => null }}>
          <ModalDialogManagerProvider>
            <GlobalModal aria-label='Test modal' open>
              Modal content
            </GlobalModal>
            {children}
          </ModalDialogManagerProvider>
        </ComponentProvider>
      </ChatProvider>
    );

    const { result } = renderHook(() => useNotificationApi(), { wrapper });

    await waitFor(() => {
      result.current.addNotification({
        emitter: 'test',
        message: 'Failed',
        severity: 'error',
      });

      expect(add).toHaveBeenLastCalledWith(
        expect.objectContaining({
          options: expect.objectContaining({
            tags: ['target:modal'],
          }),
        }),
      );
    });
  });
});

describe('the thread of a notification raised inside it', () => {
  const thread = fromPartial<Thread>({ id: 'parent-a' });

  const raiseInThread = (params: Partial<AddNotificationParams> = {}) => {
    const add = vi.fn();
    const client = { notifications: { add } };
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <ChatProvider value={mockChatContext({ client })}>
        <ThreadProvider thread={thread}>{children}</ThreadProvider>
      </ChatProvider>
    );
    const { result } = renderHook(() => useNotificationApi(), { wrapper });

    result.current.addNotification({ emitter: 'test', message: 'Failed', ...params });

    return add.mock.calls[0][0].origin;
  };

  it('is added to the context the caller passes', () => {
    expect(raiseInThread({ context: { messageId: 'm1' } }).context).toEqual({
      messageId: 'm1',
      thread,
    });
  });

  it('does not replace a thread the caller names', () => {
    const namedThread = fromPartial<Thread>({ id: 'parent-b' });

    expect(raiseInThread({ context: { thread: namedThread } }).context).toEqual({
      thread: namedThread,
    });
  });

  it('is left out when the notification targets another panel', () => {
    expect(raiseInThread({ targetPanels: ['channel'] })).toEqual({ emitter: 'test' });
  });
});
