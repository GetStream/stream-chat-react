import { useCallback, useEffect, useRef } from 'react';
import { useChannel, useChatContext } from '../../../context';
import { useMessagePaginator } from '../../../hooks';
import { useStateStore } from '../../../store';
import { useMarkReadEnabled } from '../../Channel/hooks/useMarkReadEnabled';
import { useThreadContext } from '../../Threads';
import type { Channel, ChannelConfig, EventPayload } from 'stream-chat';
import { nowNs } from 'stream-chat';

const readEventsSelector = ({ readEvents }: ChannelConfig) => ({
  localUnreadCountEnabled: readEvents.localUnreadCountEnabled,
});

const hasReadLastMessage = (channel: Channel, userId: string) => {
  // `latestMessage`, not `anchoredHeadItem`: marking read records `latestMessage`, which skips
  // messages that do not count as the channel's latest (e.g. error and ephemeral messages).
  const latestMessageIdInChannel = channel.messagePaginator.latestMessage?.id;
  const lastReadMessageIdServer = channel.state.read[userId]?.last_read_message_id;
  return latestMessageIdInChannel === lastReadMessageIdServer;
};

type UseMarkReadParams = {
  hasMoreNewer: boolean;
  isMessageListScrolledToBottom: boolean;
  // todo: remove and infer only from useThreadContext return value - if undefined, not a thread list
  messageListIsThread: boolean;
  /**
   * Whether the last message is fully shown. Pass it when the at-bottom flag is thresholded and can
   * read true while the last message is partly clipped. Defaults to true, so only the flag applies.
   */
  isAtTrueBottom?: boolean;
};

/**
 * Marks the channel or thread read when the user is caught up at the bottom, clears the
 * paginator's unread snapshot on that catch-up, and tells the paginator whether the user is
 * viewing live.
 */
export const useMarkRead = ({
  hasMoreNewer,
  isAtTrueBottom = true,
  isMessageListScrolledToBottom,
  messageListIsThread,
}: UseMarkReadParams) => {
  const { client } = useChatContext();
  const channel = useChannel();
  const { localUnreadCountEnabled } = useStateStore(
    channel.configState,
    readEventsSelector,
  );
  const markReadEnabled = useMarkReadEnabled(channel);
  const thread = useThreadContext();
  const messagePaginator = useMessagePaginator();

  const isThreadList = !!thread || messageListIsThread;

  // Whether the hook may mark read a channel that is soft unread (`channel.state.softUnread`).
  // Set when the channel opens soft unread or the list leaves the live bottom; cleared by every
  // check at the live bottom. So a channel marked soft unread at the bottom stays unread until the
  // user scrolls away and back or reopens the channel. A re-measure that moves the list off the
  // bottom and back also allows it, as it looks like a scroll. The list remounts per channel
  // (`getMessageSourceKey`), so the ref starts fresh for each channel.
  const canClearSoftUnreadRef = useRef(channel.state.softUnread);

  const markRead = useCallback(() => {
    client.messageDeliveryReporter.throttledMarkRead(thread ?? channel);
  }, [channel, client.messageDeliveryReporter, thread]);

  // Clears the unread snapshot the separator and banner render from, which the LLC never clears on
  // `message.read`. Not called on the initial open, so the separator stays where the user left off.
  const resetUnreadSnapshot = useCallback(() => {
    const loadedItems = messagePaginator.state.getLatestValue().items ?? [];
    const previous = messagePaginator.unreadStateSnapshot.getLatestValue();
    messagePaginator.unreadStateSnapshot.next({
      ...previous,
      firstUnreadMessageId: null,
      lastReadAt: nowNs(),
      lastReadMessageId:
        loadedItems[loadedItems.length - 1]?.id ?? previous.lastReadMessageId,
      unreadCount: 0,
    });
  }, [messagePaginator]);

  useEffect(() => {
    // Leaving the live bottom arms the ref. Hiding the tab does not, so the visibility is not part
    // of this check.
    if (!(isMessageListScrolledToBottom && isAtTrueBottom && !hasMoreNewer)) {
      canClearSoftUnreadRef.current = true;
    }
  }, [hasMoreNewer, isAtTrueBottom, isMessageListScrolledToBottom]);

  useEffect(() => {
    // Live means the tab is visible, the list is at the bottom and no newer messages lie beyond the
    // loaded window. While live, the LLC skips the own-unread bump on `message.new`, so the
    // separator and banner do not flash.
    const pushViewingLive = () =>
      messagePaginator.setViewingLive(
        !document.hidden &&
          isMessageListScrolledToBottom &&
          isAtTrueBottom &&
          !hasMoreNewer,
      );

    pushViewingLive();
    document.addEventListener('visibilitychange', pushViewingLive);

    return () => {
      document.removeEventListener('visibilitychange', pushViewingLive);
      messagePaginator.setViewingLive(false);
    };
  }, [hasMoreNewer, isAtTrueBottom, isMessageListScrolledToBottom, messagePaginator]);

  useEffect(() => {
    // Without own read state, a channel counting unread locally still needs the catch-up; the LLC
    // resets it locally instead of sending a request.
    if (!markReadEnabled && !localUnreadCountEnabled) return;
    const shouldMarkRead = () => {
      const wasMarkedUnread =
        !!messagePaginator.unreadStateSnapshot.getLatestValue().firstUnreadMessageId;

      const hasUnreadMessages = isThreadList
        ? (thread?.ownUnreadCount ?? 0) > 0
        : !!client.user?.id &&
          (!hasReadLastMessage(channel, client.user.id) ||
            (canClearSoftUnreadRef.current && channel.state.softUnread));

      const isAtLiveBottom = isAtTrueBottom && messagePaginator.isViewingLive;
      // Every decision at the live bottom disarms the ref, whether or not it marks read.
      if (isAtLiveBottom) canClearSoftUnreadRef.current = false;

      return isAtLiveBottom && !wasMarkedUnread && hasUnreadMessages;
    };

    const onVisibilityChange = () => {
      if (shouldMarkRead()) {
        resetUnreadSnapshot();
        markRead();
      }
    };

    const handleMessageNew = (event: EventPayload<'message.new'>) => {
      const threadUpdated = !!thread && event.message?.parent_id === thread.id;
      const mainChannelUpdated =
        !event.message?.parent_id || event.message?.show_in_channel;
      const activeCollectionUpdated = isThreadList ? threadUpdated : mainChannelUpdated;
      if (!activeCollectionUpdated) return;

      if (shouldMarkRead()) {
        resetUnreadSnapshot();
        markRead();
      }
    };

    const subscription = channel.on('message.new', handleMessageNew);
    document.addEventListener('visibilitychange', onVisibilityChange);

    if (shouldMarkRead()) {
      markRead();
    }

    return () => {
      subscription.unsubscribe();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [
    channel,
    client,
    hasMoreNewer,
    isAtTrueBottom,
    isMessageListScrolledToBottom,
    markRead,
    resetUnreadSnapshot,
    isThreadList,
    localUnreadCountEnabled,
    markReadEnabled,
    messagePaginator,
    thread,
  ]);
};
