import { useEffect } from 'react';
import type { ScheduledMessagesView } from 'stream-chat';

import { useChatContext } from '../../../context';
import { useChannelScheduledMessagesAvailability } from './useChannelScheduledMessagesAvailability';
import { useScheduledMessages } from './useScheduledMessages';

/**
 * The messages of a channel's scheduled-message view: `channel.scheduledMessages` or
 * `thread.scheduledMessages`. The channel query fills the channel's list; this loads it only for a
 * channel queried without it (`queryChannels` leaves it out when the page's channels hold over 100)
 * where the user can schedule messages.
 */
export const useChannelScheduledMessages = (view: ScheduledMessagesView) => {
  const { client } = useChatContext();
  const { cid } = view.paginator;
  const channel = cid ? client.channelManager.get(cid) : undefined;
  const { initialized, isUnavailable } = useChannelScheduledMessagesAvailability(channel);

  useEffect(() => {
    if (!channel || !initialized || isUnavailable) return;
    channel.ensureScheduledMessagesLoaded();
  }, [channel, initialized, isUnavailable]);

  return useScheduledMessages(view);
};
