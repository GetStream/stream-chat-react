import { useEffect } from 'react';
import type { Channel, MessagePaginator } from 'stream-chat';

type UseReturnToLatestMessagesOnLeaveParams = {
  channel: Channel;
  messagePaginator: MessagePaginator;
};

const displayCounts = new WeakMap<MessagePaginator, number>();

const changeDisplayCount = (messagePaginator: MessagePaginator, change: number) => {
  const displayCount = (displayCounts.get(messagePaginator) ?? 0) + change;
  displayCounts.set(messagePaginator, displayCount);
};

const isLeftEverywhere = ({
  channel,
  messagePaginator,
}: UseReturnToLatestMessagesOnLeaveParams) =>
  !displayCounts.get(messagePaginator) && !channel.pendingDisposal;

const needsLatestMessagesShown = (messagePaginator: MessagePaginator) => {
  if (!messagePaginator.items?.length) return false;
  if (messagePaginator.isLoading) return messagePaginator.isActiveIntervalAtHead;
  return !messagePaginator.isActiveIntervalAtHead;
};

const returnToLatestMessages = (params: UseReturnToLatestMessagesOnLeaveParams) => {
  if (!isLeftEverywhere(params)) return;

  const { messagePaginator } = params;
  messagePaginator.clearMessageFocusSignal();

  if (!needsLatestMessagesShown(messagePaginator)) return;

  messagePaginator.jumpToTheLatestMessage().catch((error: unknown) => {
    console.warn('Returning to the latest messages failed:', error);
  });
};

export const useReturnToLatestMessagesOnLeave = ({
  channel,
  messagePaginator,
}: UseReturnToLatestMessagesOnLeaveParams) => {
  useEffect(() => {
    changeDisplayCount(messagePaginator, 1);

    return () => {
      changeDisplayCount(messagePaginator, -1);
      queueMicrotask(() => returnToLatestMessages({ channel, messagePaginator }));
    };
  }, [channel, messagePaginator]);
};
