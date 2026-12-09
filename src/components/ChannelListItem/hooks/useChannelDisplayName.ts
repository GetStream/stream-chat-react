import { useMemo } from 'react';
import type { Channel } from 'stream-chat';

import { useChatContext } from '../../../context';
import { useTranslationContext } from '../../../context/TranslationContext';
import { useStateStore } from '../../../store';
import {
  channelDisplayStateSelector,
  deriveChannelDisplayName,
  resolveChannelDisplayState,
} from '../channelDisplayState';
import type { ChannelDisplayState } from '../channelDisplayState';

/**
 * Channel display name, resolved in order:
 * 1. channel.data.custom.name
 * 2. DM (exactly 2 members): other member's name, then the translated "Direct message"
 * 3. Group (3+ members): comma-separated list of 2 other members' names (no ellipsis)
 * 4. undefined otherwise
 *
 * Re-derived from the channel's `data` and `members`, so it changes only when this channel does:
 * an updated user reaches it through the member the client replaces.
 *
 * @param channel - Channel to name.
 * @returns The display name, or undefined.
 */
export const useChannelDisplayName = (
  channel: Channel | undefined,
  fallbackDisplayState?: ChannelDisplayState,
): string | undefined => {
  const { client } = useChatContext();
  const { t } = useTranslationContext();
  const directMessageLabel = t(
    'channelListItem.channelDisplayName.directMessage.label',
    'Direct message',
  );
  const channelDisplayState = useStateStore(channel?.state, channelDisplayStateSelector);
  const currentUserId = client.userID ?? undefined;

  return useMemo(() => {
    const displayState = resolveChannelDisplayState(
      channelDisplayState,
      fallbackDisplayState,
    );
    if (!displayState) return undefined;

    const displayName = deriveChannelDisplayName(
      displayState,
      directMessageLabel,
      currentUserId,
    );
    return displayName;
  }, [channelDisplayState, currentUserId, directMessageLabel, fallbackDisplayState]);
};
