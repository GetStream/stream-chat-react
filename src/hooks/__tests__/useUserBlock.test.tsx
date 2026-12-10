import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import type { StreamChat } from 'stream-chat';

import { Chat } from '../../components/Chat';
import { getTestClientWithUser } from '../../mock-builders';
import {
  isBlockableUser,
  type UserBlockNotificationTypes,
  useUserBlock,
  type UseUserBlockParams,
} from '../useUserBlock';

const ownUserId = 'own-user';
const otherUserId = 'other-user';
const emitter = 'UseUserBlockTest';

const customNotificationTypes: UserBlockNotificationTypes = {
  blockFailed: 'custom:block:failed',
  blockSucceeded: 'custom:block:success',
  unblockFailed: 'custom:unblock:failed',
  unblockSucceeded: 'custom:unblock:success',
};

const renderUseUserBlock = (
  client: StreamChat,
  params: Partial<UseUserBlockParams> = {},
) => {
  const context = { source: 'test' };
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <Chat client={client}>{children}</Chat>
  );

  return renderHook(() => useUserBlock({ context, emitter, ...params }), {
    wrapper,
  });
};

describe('isBlockableUser', () => {
  it('allows another user', () => {
    expect(isBlockableUser(otherUserId, ownUserId)).toBe(true);
  });

  it('rejects the current user', () => {
    expect(isBlockableUser(ownUserId, ownUserId)).toBe(false);
  });

  it('rejects a missing user', () => {
    expect(isBlockableUser(undefined, ownUserId)).toBe(false);
  });
});

describe('useUserBlock', () => {
  let client: StreamChat;

  beforeEach(async () => {
    client = await getTestClientWithUser({ id: ownUserId });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads the blocked state from client.blockedUsers and follows its updates', () => {
    const { result } = renderUseUserBlock(client, { userId: otherUserId });

    expect(result.current.isBlocked).toBe(false);

    act(() => {
      client.blockedUsers.partialNext({ userIds: [otherUserId] });
    });

    expect(result.current.isBlocked).toBe(true);
  });

  it('blocks an unblocked user and publishes a success notification', async () => {
    const blockUserSpy = vi.spyOn(client, 'blockUser').mockResolvedValue(fromPartial({}));
    const addSpy = vi.spyOn(client.notifications, 'add');
    const { result } = renderUseUserBlock(client, { userId: otherUserId });

    await act(() => result.current.toggleBlock());

    expect(blockUserSpy).toHaveBeenCalledWith(otherUserId);
    expect(addSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'User blocked',
        options: expect.objectContaining({
          severity: 'success',
          type: 'api:user:block:success',
        }),
        origin: expect.objectContaining({ context: { source: 'test' }, emitter }),
      }),
    );
  });

  it('unblocks a blocked user and publishes a success notification', async () => {
    client.blockedUsers.partialNext({ userIds: [otherUserId] });
    const unblockUserSpy = vi
      .spyOn(client, 'unblockUser')
      .mockResolvedValue(fromPartial({}));
    const addSpy = vi.spyOn(client.notifications, 'add');
    const { result } = renderUseUserBlock(client, { userId: otherUserId });

    await act(() => result.current.toggleBlock());

    expect(unblockUserSpy).toHaveBeenCalledWith(otherUserId);
    expect(addSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'User unblocked',
        options: expect.objectContaining({
          severity: 'success',
          type: 'api:user:unblock:success',
        }),
      }),
    );
  });

  it('publishes an error notification when blocking fails', async () => {
    const error = new Error('block failed');
    vi.spyOn(client, 'blockUser').mockRejectedValueOnce(error);
    const addSpy = vi.spyOn(client.notifications, 'add');
    const { result } = renderUseUserBlock(client, { userId: otherUserId });

    await act(() => result.current.toggleBlock());

    expect(addSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Error blocking user',
        options: expect.objectContaining({
          originalError: error,
          severity: 'error',
          type: 'api:user:block:failed',
        }),
      }),
    );
  });

  it('publishes an error notification when unblocking fails', async () => {
    client.blockedUsers.partialNext({ userIds: [otherUserId] });
    const error = new Error('unblock failed');
    vi.spyOn(client, 'unblockUser').mockRejectedValueOnce(error);
    const addSpy = vi.spyOn(client.notifications, 'add');
    const { result } = renderUseUserBlock(client, { userId: otherUserId });

    await act(() => result.current.toggleBlock());

    expect(addSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Error unblocking user',
        options: expect.objectContaining({
          originalError: error,
          severity: 'error',
          type: 'api:user:unblock:failed',
        }),
      }),
    );
  });

  it('publishes the notification types it is given', async () => {
    vi.spyOn(client, 'blockUser').mockResolvedValueOnce(fromPartial({}));
    vi.spyOn(client, 'unblockUser').mockRejectedValueOnce(new Error('unblock failed'));
    const addSpy = vi.spyOn(client.notifications, 'add');
    const { result } = renderUseUserBlock(client, {
      notificationTypes: customNotificationTypes,
      userId: otherUserId,
    });

    await act(() => result.current.toggleBlock());
    act(() => {
      client.blockedUsers.partialNext({ userIds: [otherUserId] });
    });
    await act(() => result.current.toggleBlock());

    const publishedTypes = addSpy.mock.calls.map(
      ([notification]) => notification.options?.type,
    );
    expect(publishedTypes).toEqual(['custom:block:success', 'custom:unblock:failed']);
  });

  it('publishes the error messages it is given', async () => {
    vi.spyOn(client, 'blockUser').mockRejectedValueOnce(new Error('block failed'));
    vi.spyOn(client, 'unblockUser').mockRejectedValueOnce(new Error('unblock failed'));
    const addSpy = vi.spyOn(client.notifications, 'add');
    const { result } = renderUseUserBlock(client, {
      errorMessages: {
        blockFailed: 'Custom block error',
        unblockFailed: 'Custom unblock error',
      },
      userId: otherUserId,
    });

    await act(() => result.current.toggleBlock());
    act(() => {
      client.blockedUsers.partialNext({ userIds: [otherUserId] });
    });
    await act(() => result.current.toggleBlock());

    const publishedMessages = addSpy.mock.calls.map(
      ([notification]) => notification.message,
    );
    expect(publishedMessages).toEqual(['Custom block error', 'Custom unblock error']);
  });

  it('does nothing without a user', async () => {
    const blockUserSpy = vi.spyOn(client, 'blockUser');
    const addSpy = vi.spyOn(client.notifications, 'add');
    const { result } = renderUseUserBlock(client);

    await act(() => result.current.toggleBlock());

    expect(result.current.isBlocked).toBe(false);
    expect(blockUserSpy).not.toHaveBeenCalled();
    expect(addSpy).not.toHaveBeenCalled();
  });

  it('keeps toggleBlock stable across renders', () => {
    const { rerender, result } = renderUseUserBlock(client, { userId: otherUserId });
    const { toggleBlock } = result.current;

    rerender();

    expect(result.current.toggleBlock).toBe(toggleBlock);
  });
});
