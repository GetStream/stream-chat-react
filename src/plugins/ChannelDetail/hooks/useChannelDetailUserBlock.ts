import { useTranslationContext } from '../../../context';
import { useUserBlock } from '../../../hooks/useUserBlock';
import { useChannelDetailContext } from '../ChannelDetailContext';

export const useChannelDetailUserBlock = (
  userId: string | undefined,
  emitter: string,
) => {
  const { t } = useTranslationContext();
  const { channel } = useChannelDetailContext();

  const userBlock = useUserBlock({
    context: { channel },
    emitter,
    errorMessages: {
      blockFailed: t(
        'channelDetail.channelManagementActions.errorBlockingUser.text',
        'Error blocking user',
      ),
      unblockFailed: t(
        'channelDetail.channelManagementActions.errorUnblockingUser.text',
        'Error unblocking user',
      ),
    },
    userId,
  });

  return userBlock;
};
