import type { BlockedUsersState } from 'stream-chat';

import { useChatContext, useTranslationContext } from '../context';
import { useNotificationApi } from '../components/Notifications';
import { useStateStore } from '../store';
import { useStableCallback } from '../utils';

const blockedUsersSelector = ({ userIds }: BlockedUsersState) => ({
  blockedUserIds: userIds,
});

const toError = (error: unknown) =>
  error instanceof Error ? error : new Error('An unknown error occurred');

export const isBlockableUser = (userId?: string, ownUserId?: string) =>
  !!userId && userId !== ownUserId;

export const useUserBlock = (
  userId: string | undefined,
  emitter: string,
  context: Record<string, unknown>,
) => {
  const { client } = useChatContext();
  const { addNotification } = useNotificationApi();
  const { t } = useTranslationContext();

  const { blockedUserIds } = useStateStore(client.blockedUsers, blockedUsersSelector);

  const isBlocked = !!userId && blockedUserIds.includes(userId);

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
          type: 'api:user:unblock:success',
        });
      } else {
        await client.blockUser(userId);
        addNotification({
          context,
          emitter,
          message: t('common.userBlocked.text', 'User blocked'),
          severity: 'success',
          type: 'api:user:block:success',
        });
      }
    } catch (error) {
      addNotification({
        context,
        emitter,
        error: toError(error),
        message: isBlocked
          ? t('common.errorUnblockingUser.text', 'Error unblocking user')
          : t('common.errorBlockingUser.text', 'Error blocking user'),
        severity: 'error',
        type: isBlocked ? 'api:user:unblock:failed' : 'api:user:block:failed',
      });
    }
  });

  return { isBlocked, toggleBlock };
};
