import type { BlockedUsersState } from 'stream-chat';

import { useChatContext, useTranslationContext } from '../context';
import { useNotificationApi } from '../components/Notifications';
import { useStateStore } from '../store';
import { useStableCallback } from '../utils';

export type UserBlockNotificationTypes = {
  blockFailed: string;
  blockSucceeded: string;
  unblockFailed: string;
  unblockSucceeded: string;
};

export type UserBlockErrorMessages = {
  blockFailed: string;
  unblockFailed: string;
};

export type UseUserBlockParams = {
  context: Record<string, unknown>;
  emitter: string;
  errorMessages?: UserBlockErrorMessages;
  notificationTypes?: UserBlockNotificationTypes;
  userId?: string;
};

const USER_BLOCK_NOTIFICATION_TYPES: UserBlockNotificationTypes = {
  blockFailed: 'api:user:block:failed',
  blockSucceeded: 'api:user:block:success',
  unblockFailed: 'api:user:unblock:failed',
  unblockSucceeded: 'api:user:unblock:success',
};

const blockedUsersSelector = ({ userIds }: BlockedUsersState) => ({
  blockedUserIds: userIds,
});

const toError = (error: unknown) =>
  error instanceof Error ? error : new Error('An unknown error occurred');

export const isBlockableUser = (userId?: string, ownUserId?: string) =>
  !!userId && userId !== ownUserId;

export const useUserBlock = ({
  context,
  emitter,
  errorMessages,
  notificationTypes = USER_BLOCK_NOTIFICATION_TYPES,
  userId,
}: UseUserBlockParams) => {
  const { client } = useChatContext();
  const { addNotification } = useNotificationApi();
  const { t } = useTranslationContext();

  const { blockedUserIds } = useStateStore(client.blockedUsers, blockedUsersSelector);

  const isBlocked = !!userId && blockedUserIds.includes(userId);
  const {
    blockFailed = t('common.errorBlockingUser.text', 'Error blocking user'),
    unblockFailed = t('common.errorUnblockingUser.text', 'Error unblocking user'),
  } = errorMessages ?? {};

  const toggleBlock = useStableCallback(async () => {
    if (!userId) return;

    try {
      if (isBlocked) {
        await client.unblockUser(userId);
        addNotification({
          context,
          emitter,
          message: t('common.userUnblocked.text', 'User unblocked'),
          severity: 'success',
          type: notificationTypes.unblockSucceeded,
        });
      } else {
        await client.blockUser(userId);
        addNotification({
          context,
          emitter,
          message: t('common.userBlocked.text', 'User blocked'),
          severity: 'success',
          type: notificationTypes.blockSucceeded,
        });
      }
    } catch (error) {
      addNotification({
        context,
        emitter,
        error: toError(error),
        message: isBlocked ? unblockFailed : blockFailed,
        severity: 'error',
        type: isBlocked ? notificationTypes.unblockFailed : notificationTypes.blockFailed,
      });
    }
  });

  return { isBlocked, toggleBlock };
};
