import { useMemo, useRef } from 'react';
import type { RenderedMessage } from '../../utils';
import { isLocalMessage } from '../../utils';

const STATUSES_EXCLUDED_FROM_PREPEND = {
  failed: true,
  sending: true,
} as const as Record<string, boolean>;

/**
 * How far the list's first item sits above where the list started, for Virtuoso's
 * `firstItemIndex`: it grows by the messages prepended (an older page), so every message keeps its
 * Virtuoso index and Virtuoso keeps the content still. It is reset to 0 when the list jumps to a
 * set that shares no message with the previous one.
 *
 * It does not shrink when messages drop from the top (the oldest messages pruned as new ones
 * arrive, see the paginator's `maxLoadedItems`, which happens only at the newest messages): the
 * remaining messages move up an index each, and Virtuoso sees the content of its last items change
 * in place, as it would for an edit. Raising `firstItemIndex` instead would have Virtuoso shift its
 * item sizes, which it does outside the state its later measurements build on (react-virtuoso 2
 * and 4 alike): the next measurement undoes the shift, leaving sizes on the wrong items, the list
 * short of the newest message and the content jumping as the reader scrolls up.
 */
export function usePrependedMessagesCount(
  messages: RenderedMessage[],
  hasDateSeparator: boolean,
) {
  const firstRealMessageIndex = hasDateSeparator ? 1 : 0;
  // The messages of the last counted change: ID → index among all rendered items.
  const previousMessageIndexes = useRef<Map<string, number>>(new Map());
  const previousFirstMessageId = useRef<string | undefined>(undefined);
  const previousNumItemsPrepended = useRef(0);

  const numItemsPrepended = useMemo(() => {
    if (!messages || !messages.length) {
      previousMessageIndexes.current = new Map();
      previousFirstMessageId.current = undefined;
      previousNumItemsPrepended.current = 0;
      return 0;
    }

    const currentFirstMessage = messages[firstRealMessageIndex];

    if (currentFirstMessage?.id === previousFirstMessageId.current) {
      // The first message stayed: messages were appended or changed below it.
      previousMessageIndexes.current = indexMessages(messages);
      return previousNumItemsPrepended.current;
    }

    // Messages A then B sent within milliseconds (e.g. in an empty channel) can briefly reorder:
    // when the response for A arrives with a later `created_at`, B ("sending") sorts first and A
    // moves to index 1, which would count as a prepend and make VirtualizedMessageList read a
    // non-existent index. So a first message that is "sending" or "failed" is never a prepend.
    const currentFirstMessageStatus = isLocalMessage(currentFirstMessage)
      ? currentFirstMessage.status
      : undefined;
    if (
      currentFirstMessageStatus &&
      STATUSES_EXCLUDED_FROM_PREPEND[currentFirstMessageStatus]
    ) {
      return previousNumItemsPrepended.current;
    }

    // The first message also shown before tells how far the items moved: down by the messages
    // prepended above it (counted), or up by those dropped from the top (not counted, see above).
    const previousIndexes = previousMessageIndexes.current;
    let shift: number | undefined;
    for (let index = 0; index < messages.length; index += 1) {
      const message = messages[index];
      if (!isLocalMessage(message)) continue;
      const previousIndex = previousIndexes.get(message.id);
      if (previousIndex === undefined) continue;
      shift = index - previousIndex;
      break;
    }

    previousMessageIndexes.current = indexMessages(messages);
    previousFirstMessageId.current = currentFirstMessage?.id;
    // No message in common means the list jumped: reset the count.
    previousNumItemsPrepended.current =
      shift === undefined ? 0 : previousNumItemsPrepended.current + Math.max(shift, 0);
    return previousNumItemsPrepended.current;
    // TODO: there's a bug here, the messages prop is the same array instance (something mutates it)
    // that's why the second dependency is necessary
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstRealMessageIndex, messages, messages?.length]);

  return numItemsPrepended;
}

const indexMessages = (messages: RenderedMessage[]) => {
  const indexes = new Map<string, number>();
  messages.forEach((message, index) => {
    if (isLocalMessage(message)) indexes.set(message.id, index);
  });
  return indexes;
};
