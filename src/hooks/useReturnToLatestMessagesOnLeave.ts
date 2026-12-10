import { useEffect } from 'react';
import type { Channel, MessagePaginator, Thread } from 'stream-chat';

type UseReturnToLatestMessagesOnLeaveParams = {
  channel: Channel;
  thread?: Thread;
};

const displayCounts = new WeakMap<MessagePaginator, number>();

const changeDisplayCount = (messagePaginator: MessagePaginator, change: number) => {
  const displayCount = (displayCounts.get(messagePaginator) ?? 0) + change;
  displayCounts.set(messagePaginator, displayCount);
};

const isTornDown = ({ channel, thread }: UseReturnToLatestMessagesOnLeaveParams) =>
  channel.pendingDisposal || (!!thread && !thread.hasSubscriptions);

const needsLatestMessagesShown = (messagePaginator: MessagePaginator) =>
  !!messagePaginator.items?.length &&
  (messagePaginator.isLoading || !messagePaginator.isActiveIntervalAtHead);

const returnToLatestMessages = (params: UseReturnToLatestMessagesOnLeaveParams) => {
  const { channel, thread } = params;
  const { messagePaginator } = thread ?? channel;
  const isStillShown = !!displayCounts.get(messagePaginator);
  if (isStillShown || isTornDown(params)) return;

  messagePaginator.clearMessageFocusSignal();

  if (!needsLatestMessagesShown(messagePaginator)) return;

  messagePaginator.jumpToTheLatestMessage().catch((error: unknown) => {
    console.warn('Returning to the latest messages failed:', error);
  });
};

export const useReturnToLatestMessagesOnLeave = ({
  channel,
  thread,
}: UseReturnToLatestMessagesOnLeaveParams) => {
  useEffect(() => {
    const { messagePaginator } = thread ?? channel;
    changeDisplayCount(messagePaginator, 1);

    return () => {
      changeDisplayCount(messagePaginator, -1);
      queueMicrotask(() => returnToLatestMessages({ channel, thread }));
    };
  }, [channel, thread]);
};
