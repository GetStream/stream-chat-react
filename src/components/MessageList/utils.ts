import { nanoid } from 'nanoid';

import { CUSTOM_MESSAGE_TYPE } from '../../constants/messageTypes';
import { isMessageEdited } from '../Message/utils';
import { isDate } from '../../i18n';
import type { TranslationContextValue } from '../../context/TranslationContext';

import type {
  Channel,
  LocalMessage,
  TimestampNS,
  UnreadSnapshotState,
} from 'stream-chat';
import { convertTimestampToDate, nsToMs } from 'stream-chat';

type IntroMessage = {
  customType: typeof CUSTOM_MESSAGE_TYPE.intro;
  id: string;
};

type DateSeparatorMessage = {
  customType: typeof CUSTOM_MESSAGE_TYPE.date;
  /** A `Date`, not the numeric timestamp: `isDateSeparatorMessage` requires one. */
  date: Date;
  id: string;
  /**
   * Never set by `processMessages`. Separators carry no `type`; narrow with
   * `isDateSeparatorMessage`.
   * @deprecated Use `UnreadMessagesSeparator`. Removed in the next major version.
   */
  unread?: boolean;
};

export type RenderedMessage = LocalMessage | DateSeparatorMessage | IntroMessage;

type ProcessMessagesContext = {
  /** ID of the connected user. */
  userId: string;
  /** Filters deleted messages out of the result. */
  hideDeletedMessages?: boolean;
  /**
   * Has no effect; forwarded to `reviewProcessedMessage`.
   * @deprecated Use `UnreadMessagesSeparator`. Removed in the next major version.
   */
  hideNewMessageSeparator?: boolean;
  /** Last read time in unix ns (`channel.lastRead()`), forwarded to `reviewProcessedMessage`. */
  lastRead?: TimestampNS | null;
  /** Inserts date separators between messages posted on different days. */
  withDateSeparator?: boolean;
};

export type ProcessMessagesParams = ProcessMessagesContext & {
  messages: LocalMessage[];
  reviewProcessedMessage?: (params: {
    /** Items built for the processed message: its separator, if any, then the message itself. */
    changes: RenderedMessage[];
    /** Config params forwarded from `processMessages`. */
    context: ProcessMessagesContext;
    /** Index of the processed message in `messages`. */
    index: number;
    /** The input messages. */
    messages: LocalMessage[];
    /** Items built so far, before this message's `changes`. */
    processedMessages: RenderedMessage[];
  }) => LocalMessage[];
  /**
   * Receives the ephemeral giphy preview message, which is left out of the result, or `undefined`
   * when there is none.
   */
  setGiphyPreviewMessage?: React.Dispatch<React.SetStateAction<LocalMessage | undefined>>;
};

/**
 * Prepares messages for rendering: inserts a date separator at the first message and wherever the
 * day changes, optionally drops deleted ones, and hands the ephemeral giphy preview to
 * `setGiphyPreviewMessage`.
 *
 * @param params - Only `messages` and `userId` are required.
 * @returns The messages to render, with separators inserted.
 */
export const processMessages = (params: ProcessMessagesParams) => {
  const { messages, reviewProcessedMessage, setGiphyPreviewMessage, ...context } = params;
  const { hideDeletedMessages, withDateSeparator } = context;

  let ephemeralMessagePresent = false;
  let lastDateSeparator;
  const newMessages: RenderedMessage[] = [];

  for (let i = 0; i < messages.length; i += 1) {
    const message = messages[i];

    if (hideDeletedMessages && message.type === 'deleted') {
      continue;
    }

    if (
      setGiphyPreviewMessage &&
      message.type === 'ephemeral' &&
      message.command === 'giphy'
    ) {
      ephemeralMessagePresent = true;
      setGiphyPreviewMessage(message);
      continue;
    }

    const changes: RenderedMessage[] = [];
    // `undefined` when the timestamp is unusable, so no separator is built for that message.
    const messageCreatedAt = convertTimestampToDate(message.created_at);
    const messageDate = messageCreatedAt ? messageCreatedAt.toDateString() : '';
    const previousMessage = messages[i - 1];
    // `''` when the previous message has no usable timestamp, so the current one still gets a
    // separator.
    const previousCreatedAt = withDateSeparator
      ? convertTimestampToDate(previousMessage?.created_at)
      : undefined;
    const prevMessageDate = previousCreatedAt ? previousCreatedAt.toDateString() : '';

    if (
      withDateSeparator &&
      (i === 0 || // the first message always gets a separator
        messageDate !== prevMessageDate || // the date changed
        // Hidden deleted messages: add a separator if the last separator is for another date.
        (hideDeletedMessages &&
          previousMessage?.type === 'deleted' &&
          lastDateSeparator !== messageDate))
    ) {
      lastDateSeparator = messageDate;

      const separator: DateSeparatorMessage | undefined = messageCreatedAt && {
        customType: CUSTOM_MESSAGE_TYPE.date,
        date: messageCreatedAt,
        id: makeDateMessageId(messageCreatedAt),
      };
      changes.push(...(separator ? [separator] : []), message);
    } else {
      changes.push(message);
    }

    newMessages.push(
      ...(reviewProcessedMessage?.({
        changes,
        context,
        index: i,
        messages,
        processedMessages: newMessages,
      }) || changes),
    );
  }

  // Clears the giphy preview state once no ephemeral giphy message remains (e.g. after Cancel).
  if (setGiphyPreviewMessage && !ephemeralMessagePresent) {
    setGiphyPreviewMessage(undefined);
  }

  return newMessages;
};

export const makeIntroMessage = (): IntroMessage => ({
  customType: CUSTOM_MESSAGE_TYPE.intro,
  id: nanoid(),
});

export const makeDateMessageId = (date?: string | Date) => {
  let idSuffix;
  try {
    idSuffix = !date ? nanoid() : date instanceof Date ? date.toISOString() : date;
  } catch (e) {
    idSuffix = nanoid();
  }
  return `${CUSTOM_MESSAGE_TYPE.date}-${idSuffix}`;
};

/**
 * Returns the ID of the latest message with status `received`, or `null`. It scans from the end, so
 * it usually iterates only the last few messages.
 *
 * @param messages - Rendered messages, oldest first.
 * @returns The message ID, or `null` when none is found.
 */
export const getLastReceived = (messages: RenderedMessage[]) => {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if ((messages[i] as LocalMessage).status === 'received') {
      return messages[i].id;
    }
  }

  return null;
};

/**
 * The `NewMessageNotification` label: the number of new messages, or a generic label when the count
 * is 0.
 */
export const getNewMessageNotificationLabel = (
  newMessageCount: number,
  t: TranslationContextValue['t'],
) => {
  const label =
    newMessageCount > 0
      ? t('common.newMessages.label', {
          count: newMessageCount,
          defaultValue_one: '{{count}} new message',
          defaultValue_other: '{{count}} new messages',
        })
      : t('messageList.newMessageNotification.newMessages.label', 'New Messages!');

  return label;
};

export const insertIntro = (
  messages: RenderedMessage[],
  headerPosition?: TimestampNS,
) => {
  const newMessages = messages;
  const intro = makeIntroMessage();

  // Without a header position the intro goes at the top.
  if (headerPosition == null) {
    newMessages.unshift(intro);
    return newMessages;
  }

  // An empty list holds only the intro.
  if (!newMessages.length) {
    newMessages.unshift(intro);
    return newMessages;
  }

  for (let i = 0; i < messages.length; i += 1) {
    const messageTime = (messages[i] as LocalMessage).created_at;

    const nextMessageTime = (messages[i + 1] as LocalMessage)?.created_at ?? null;

    // The message is older than the header position, so the intro comes after it.
    if (messageTime < headerPosition) {
      // Keep looking while the next message is also older.
      if (nextMessageTime != null && nextMessageTime < headerPosition) {
        if (messages[i + 1] && isDateSeparatorMessage(messages[i + 1])) continue;
      } else {
        newMessages.splice(i + 1, 0, intro);
        return newMessages;
      }
    }
  }

  // No message is older than the header position, so the intro precedes the whole list.
  newMessages.unshift(intro);
  return newMessages;
};

export type GroupStyle = '' | 'middle' | 'top' | 'bottom' | 'single';

// Allocation-free emptiness check; avoids the array `Object.keys(...)` allocates per message in
// `getGroupStyles`.
const isNonEmptyRecord = (record: Record<string, unknown>) => {
  for (const key in record) {
    if (Object.prototype.hasOwnProperty.call(record, key)) return true;
  }
  return false;
};

/** What a group-style function reads to place a message among its neighbors. */
export type GetGroupStylesParams = {
  /**
   * Whether the list groups consecutive messages from one user. With `false`, the default
   * `getGroupStyles` returns `single` for every message; date separators and the intro always
   * get `''`.
   */
  groupByUser: boolean;
  /** The item to compute the group style for. */
  message: RenderedMessage;
  /** Maximum time (ms) between two messages for them to stay in the same group. */
  maxTimeBetweenGroupedMessages?: number;
  /** The item rendered after `message`, if any. */
  nextMessage?: RenderedMessage;
  /** The item rendered before `message`, if any. */
  previousMessage?: RenderedMessage;
};

/** Computes the group style of a message from its neighbors. */
export type GetGroupStyles = (params: GetGroupStylesParams) => GroupStyle;

export const getGroupStyles: GetGroupStyles = ({
  groupByUser,
  maxTimeBetweenGroupedMessages,
  message,
  nextMessage,
  previousMessage,
}) => {
  if (isDateSeparatorMessage(message) || isIntroMessage(message)) return '';

  if (!groupByUser || message.attachments?.length !== 0) return 'single';

  const isTopMessage =
    !previousMessage ||
    isIntroMessage(previousMessage) ||
    isDateSeparatorMessage(previousMessage) ||
    previousMessage.type === 'system' ||
    previousMessage.type === 'error' ||
    previousMessage.attachments?.length !== 0 ||
    message.user?.id !== previousMessage.user?.id ||
    (message.reaction_groups && isNonEmptyRecord(message.reaction_groups)) ||
    isMessageEdited(previousMessage) ||
    (maxTimeBetweenGroupedMessages !== undefined &&
      // Nullish, not truthy: `0` is a valid timestamp (the epoch) and must not skip the cutoff.
      previousMessage.created_at != null &&
      message.created_at != null &&
      nsToMs(message.created_at - previousMessage.created_at) >
        maxTimeBetweenGroupedMessages);

  const isBottomMessage =
    !nextMessage ||
    isIntroMessage(nextMessage) ||
    isDateSeparatorMessage(nextMessage) ||
    nextMessage.type === 'system' ||
    nextMessage.type === 'error' ||
    nextMessage.attachments?.length !== 0 ||
    message.user?.id !== nextMessage.user?.id ||
    (nextMessage.reaction_groups && isNonEmptyRecord(nextMessage.reaction_groups)) ||
    isMessageEdited(message) ||
    (maxTimeBetweenGroupedMessages !== undefined &&
      nextMessage.created_at != null &&
      message.created_at != null &&
      nsToMs(nextMessage.created_at - message.created_at) >
        maxTimeBetweenGroupedMessages);

  if (!isTopMessage && !isBottomMessage) {
    if (message.type === 'error') return 'single';
    return 'middle';
  }

  if (isBottomMessage) {
    if (isTopMessage || message.type === 'error') return 'single';
    return 'bottom';
  }

  if (isTopMessage) return 'top';

  return '';
};

/**
 * The items to compute group styles for, the group-style function, and the list-wide options
 * (`groupByUser`, `maxTimeBetweenGroupedMessages`) passed to it for each item.
 */
export type GetMessageGroupStylesParams = Omit<
  GetGroupStylesParams,
  'message' | 'nextMessage' | 'previousMessage'
> & {
  /** The rendered items in list order; each one's neighbors come from this array. */
  messages: RenderedMessage[];
  /** Computes the group style of each message. Defaults to `getGroupStyles`. */
  getGroupStyles?: GetGroupStyles;
};

/**
 * Maps the ID of each message to its group style, computed from its neighbors in `messages`.
 * Items without a group style (such as date separators) or without an ID are left out.
 */
export const getMessageGroupStyles = ({
  getGroupStyles: getStyle = getGroupStyles,
  groupByUser,
  maxTimeBetweenGroupedMessages,
  messages,
}: GetMessageGroupStylesParams) =>
  messages.reduce<Record<string, GroupStyle>>((acc, message, i) => {
    const style = getStyle({
      groupByUser,
      maxTimeBetweenGroupedMessages,
      message,
      nextMessage: messages[i + 1],
      previousMessage: messages[i - 1],
    });
    if (style && message.id) acc[message.id] = style;
    return acc;
  }, {});

// FIXME: once the pagination state is moved from Channel to MessageList, these should be moved as well.
//  The MessageList should have configurable the limit for performing the requests.
//  This parameter would then be used within these functions
/**
 * Whether more messages probably follow a page of `returnedCountMessages`. Only a guess: a last
 * page of exactly `limit` messages looks the same, and the back-end does not say if more exist.
 *
 * @param returnedCountMessages - Number of messages the request returned.
 * @param limit - Requested page size.
 * @returns Whether `returnedCountMessages` reaches `limit`.
 */
export const hasMoreMessagesProbably = (returnedCountMessages: number, limit: number) =>
  returnedCountMessages >= limit;

export function isIntroMessage(message: unknown): message is IntroMessage {
  return (message as IntroMessage).customType === CUSTOM_MESSAGE_TYPE.intro;
}

export function isDateSeparatorMessage(
  message: unknown,
): message is DateSeparatorMessage {
  return (
    message !== null &&
    typeof message === 'object' &&
    (message as DateSeparatorMessage).customType === CUSTOM_MESSAGE_TYPE.date &&
    isDate((message as DateSeparatorMessage).date)
  );
}

export function isLocalMessage(message: unknown): message is LocalMessage {
  return !isDateSeparatorMessage(message) && !isIntroMessage(message);
}

export function isDeletedMessage(
  message: unknown,
): message is LocalMessage & { type: 'deleted' } {
  return !!message && (message as LocalMessage).type === 'deleted';
}

// todo: simplify the logic
export const getIsFirstUnreadMessage = ({
  channel,
  firstUnreadMessageId,
  isFirstMessage,
  lastReadAt,
  lastReadMessageId,
  message,
  previousMessage,
  unreadCount = 0,
}: UnreadSnapshotState & {
  channel?: Channel;
  isFirstMessage: boolean;
  message: LocalMessage;
  previousMessage?: RenderedMessage;
}) => {
  // No unread indicator in threads.
  if (message.parent_id || !channel) return false;
  // Snapshot-driven: no unread messages in the snapshot means no separator.
  if (!unreadCount) return false;

  const createdAtTimestamp = message.created_at;
  const lastReadTimestamp = lastReadAt;

  const messageIsUnread =
    createdAtTimestamp != null &&
    lastReadTimestamp != null &&
    createdAtTimestamp > lastReadTimestamp;

  const previousMessageIsLastRead =
    !!lastReadMessageId && lastReadMessageId === previousMessage?.id;

  return (
    firstUnreadMessageId === message.id ||
    (messageIsUnread && (isFirstMessage || previousMessageIsLastRead))
  );
};
