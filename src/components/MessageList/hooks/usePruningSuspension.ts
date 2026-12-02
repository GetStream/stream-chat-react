import { useEffect } from 'react';
import type { MessagePaginator } from 'stream-chat';
import { useMessagePaginator } from '../../../hooks';

type UsePruningSuspensionParams = {
  isMessageListScrolledToBottom: boolean;
};

const pruningHoldsByPaginator = new WeakMap<MessagePaginator, Set<symbol>>();

const holdPruning = (messagePaginator: MessagePaginator) => {
  const hold = Symbol('pruning-hold');
  const holds = pruningHoldsByPaginator.get(messagePaginator) ?? new Set<symbol>();
  holds.add(hold);
  pruningHoldsByPaginator.set(messagePaginator, holds);
  messagePaginator.setPruningSuspended(true);

  const releasePruning = () => {
    holds.delete(hold);
    messagePaginator.setPruningSuspended(holds.size > 0);
  };

  return releasePruning;
};

export const usePruningSuspension = ({
  isMessageListScrolledToBottom,
}: UsePruningSuspensionParams) => {
  const messagePaginator = useMessagePaginator();

  useEffect(() => {
    if (isMessageListScrolledToBottom) return;
    return holdPruning(messagePaginator);
  }, [isMessageListScrolledToBottom, messagePaginator]);
};
