import clsx from 'clsx';
import React from 'react';

import {
  useEnrichedMessages,
  useMessageListElements,
  useScrollLocationLogic,
  useUnreadMessagesNotification,
} from './hooks/MessageList';
import {
  findMessageElement,
  isMessageViewed,
  MESSAGE_VIEWED_THRESHOLDS,
} from './messageFocus';
import { getMessageSourceKey } from './messageSourceKey';
import { useHasVerticalOverflow } from './hooks/useHasVerticalOverflow';
import { useMarkRead } from './hooks/useMarkRead';
import { usePruningSuspension } from './hooks/usePruningSuspension';

import { NewMessageNotification as DefaultNewMessageNotification } from './NewMessageNotification';
import {
  NotificationList as DefaultNotificationList,
  useNotificationTarget,
} from '../Notifications';
import { useIncomingMessageAnnouncements } from '../Accessibility';
import { UnreadMessagesNotification as DefaultUnreadMessagesNotification } from './UnreadMessagesNotification';

import { DialogManagerProvider, useChannel } from '../../context';
import { useChatContext } from '../../context/ChatContext';
import { useComponentContext } from '../../context/ComponentContext';
import { MessageListContextProvider } from '../../context/MessageListContext';
import { MessageTranslationViewProvider } from '../../context/MessageTranslationViewContext';
import { useTranslationContext } from '../../context/TranslationContext';
import { MessageListEmptyUI, MessageListLoadingNextPageUI } from './ListStates';
import { TypingIndicator as DefaultTypingIndicator } from '../TypingIndicator';
import { MessageListMainPanel as DefaultMessageListMainPanel } from './MessageListMainPanel';

import { FloatingDateSeparator } from './FloatingDateSeparator';
import type { MessageRenderer, SharedMessageProps } from './renderMessages';
import { defaultRenderMessages } from './renderMessages';
import { useStableId } from '../UtilityComponents/useStableId';
import { useThreadContext } from '../Threads';
import { useThreadHead } from './hooks/useThreadHead';

import type {
  MessageFocusSignalState,
  MessagePaginatorState,
  PaginationDirection,
  TimestampNS,
} from 'stream-chat';
import type { ListEdge } from '../ListStates';
import type { GetGroupStyles, ProcessMessagesParams } from './utils';
import type { MessageProps } from '../Message/types';

import { DEFAULT_LOAD_PAGE_SCROLL_THRESHOLD } from '../../constants/limits';
import { useLastOwnMessage } from './hooks/useLastOwnMessage';
import { useStateStore } from '../../store';
import type { InfiniteScrollPaginatorProps } from '../InfiniteScrollPaginator/InfiniteScrollPaginator';
import { InfiniteScrollPaginator } from '../InfiniteScrollPaginator/InfiniteScrollPaginator';
import { useMessagePaginator } from '../../hooks';
import { ScrollToLatestMessageButton as DefaultScrollToLatestMessageButton } from './ScrollToLatestMessageButton';
import { useCanPaginateReplies } from './hooks/useCanPaginateReplies';

type MessageListWithContextProps = MessageListProps;

/** The edge of the list where a page loads: older messages at the top, newer at the bottom. */
const loadingEdgeByDirection: Record<PaginationDirection, ListEdge> = {
  headward: 'bottom',
  tailward: 'top',
};

const messagePaginatorStateSelector = (state: MessagePaginatorState) => ({
  hasMoreNewer: state.hasMoreHead,
  isLoading: state.isLoading,
  // A jump to a message, a first page or a reload loads at no edge.
  loadingEdge: state.loadingDirection && loadingEdgeByDirection[state.loadingDirection],
  messages: state.items ?? [],
});

const messageFocusSignalSelector = (state: MessageFocusSignalState) => ({
  messageFocusSignal: state.signal,
});

// For user-initiated scrolls (scroll-to-latest, jump-to-message); autoscroll stays instant. Smooth
// unless the OS prefers reduced motion (WCAG 2.3.3, `auto` scrolls instantly). Read at scroll time
// instead of through a reactive hook, which would re-render the list and perturb the paginator's
// scroll-position handling.
const getScrollBehavior = (): ScrollBehavior =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 'auto'
    : 'smooth';

const MessageListWithContext = (props: MessageListWithContextProps) => {
  const channel = useChannel();
  const {
    getGroupStyles,
    groupByUser = true,
    headerPosition,
    hideDeletedMessages = false,
    hideNewMessageSeparator = false,
    internalInfiniteScrollProps: {
      element: internalListElement = 'div',
      ref: paginatorRef,
      threshold: loadMoreScrollThreshold = DEFAULT_LOAD_PAGE_SCROLL_THRESHOLD,
      ...restInternalInfiniteScrollProps
    } = {},
    maxTimeBetweenGroupedMessages,
    reactionDetailsSort,
    renderMessages = defaultRenderMessages,
    returnAllReadData = false,
    reviewProcessedMessage,
    showUnreadNotificationAlways,
    sortReactions,
    suppressAutoscroll: suppressAutoscrollFromProps = false,
    withDateSeparator = true,
  } = props;
  // The list-wide props every message gets, the thread's parent message included.
  const messageProps: SharedMessageProps = {
    closeReactionSelectorOnClick: props.closeReactionSelectorOnClick,
    formatDate: props.formatDate,
    onMentionsClick: props.onMentionsClick,
    onMentionsHover: props.onMentionsHover,
    onUserClick: props.onUserClick,
    onUserHover: props.onUserHover,
    reactionDetailsSort,
    renderText: props.renderText,
    showAvatar: props.showAvatar,
    sortReactions,
    unsafeHTML: props.unsafeHTML,
  };
  const threadHead = useThreadHead(messageProps);
  const thread = useThreadContext();
  const isThreadList = !!thread;

  const [listElement, setListElement] = React.useState<HTMLDivElement | null>(null);
  // The paginator is the list element, and also reaches a `ref` passed in
  // `internalInfiniteScrollProps`.
  const setPaginatorElement = React.useCallback(
    (element: HTMLDivElement | null) => {
      setListElement(element);
      if (typeof paginatorRef === 'function') paginatorRef(element);
      else if (paginatorRef) paginatorRef.current = element;
    },
    [paginatorRef],
  );

  const { client, customClasses } = useChatContext();

  const {
    MessageListWrapper = 'ul',
    NewMessageNotification = DefaultNewMessageNotification,
    ScrollToLatestMessageButton = DefaultScrollToLatestMessageButton,
    TypingIndicator = DefaultTypingIndicator,
    UnreadMessagesNotification = DefaultUnreadMessagesNotification,
  } = useComponentContext();
  const messagePaginator = useMessagePaginator();

  const { hasMoreNewer, isLoading, loadingEdge, messages } = useStateStore(
    messagePaginator.state,
    messagePaginatorStateSelector,
  );
  const isLoadingOlder = loadingEdge === 'top';
  const suppressAutoscroll = suppressAutoscrollFromProps || isLoadingOlder;
  const loadOlderMessages = React.useCallback(
    () => messagePaginator.toTail(),
    [messagePaginator],
  );
  const loadNewerMessages = React.useCallback(
    () => messagePaginator.toHead(),
    [messagePaginator],
  );

  const channelUnreadUiState = useStateStore(messagePaginator.unreadStateSnapshot);
  const { messageFocusSignal } = useStateStore(
    messagePaginator.messageFocusSignal,
    messageFocusSignalSelector,
  );
  const focusedMessageId = messageFocusSignal?.messageId;

  const {
    hasNewMessages,
    isMessageListScrolledToBottom,
    onScroll,
    scrollToBottom,
    wrapperRect,
  } = useScrollLocationLogic({
    focusedMessageId,
    hasMoreNewer,
    listElement,
    loadingMore: isLoading,
    loadMoreScrollThreshold,
    messages, // todo: is it correct to base the scroll logic on an array that does not contain date separators or intro?
    scrolledUpThreshold: props.scrolledUpThreshold,
    suppressAutoscroll,
  });

  const { show: showUnreadMessagesNotification, unreadIsBelow } =
    useUnreadMessagesNotification({
      isMessageListScrolledToBottom,
      listElement,
      showAlways: !!showUnreadNotificationAlways,
    });

  useMarkRead({
    hasMoreNewer,
    isMessageListScrolledToBottom,
    messageListIsThread: isThreadList,
  });

  usePruningSuspension({ isMessageListScrolledToBottom });

  useIncomingMessageAnnouncements({
    activeThreadId: thread?.id,
    channel,
    ownUserId: client.user?.id,
    threadList: isThreadList,
  });

  const { messageGroupStyles, messages: enrichedMessages } = useEnrichedMessages({
    channel,
    getGroupStyles,
    groupByUser,
    headerPosition,
    hideDeletedMessages,
    hideNewMessageSeparator,
    maxTimeBetweenGroupedMessages,
    messages,
    reviewProcessedMessage,
    withDateSeparator,
  });

  const lastOwnMessage = useLastOwnMessage({
    messages,
    ownUserId: client.user?.id,
  });

  const elements = useMessageListElements({
    enrichedMessages,
    focusedMessageId,
    internalMessageProps: { ...messageProps, messageListRect: wrapperRect },
    lastOwnMessage,
    messageGroupStyles,
    messages,
    renderMessages,
    returnAllReadData,
  });

  const messageListClass = customClasses?.messageList || 'str-chat__message-list';

  // Stops a short thread from paging at both ends as soon as the scroller mounts.
  const canPaginateReplies = useCanPaginateReplies();

  const scrollToBottomFromNotification = React.useCallback(() => {
    if (messagePaginator.hasMoreHead) {
      // The latest page is not loaded: load it, and the message-focus signal then drives the
      // smooth scroll to the latest message via the effect below.
      messagePaginator.jumpToTheLatestMessage();
    } else {
      scrollToBottom({ behavior: getScrollBehavior() });
    }
  }, [messagePaginator, scrollToBottom]);

  // Scrolls a focused message (deep-link or quoted-reply jump, or jump-to-latest) into view and
  // starts its highlight's dismissal countdown once it has been viewed. The list can be collapsed
  // to zero width when the jump fires (e.g. a thread panel covers the channel), so the initial
  // scroll uses stale geometry and a countdown started at the jump would expire before the user
  // sees the message. Hence the relayout re-center (a resize never fires from scrolling, so it
  // cannot fight the smooth scroll) and the IntersectionObserver below.
  React.useLayoutEffect(() => {
    if (!messageFocusSignal || !listElement) return;
    const { messageId, token } = messageFocusSignal;

    const findTarget = () => findMessageElement(listElement, messageId);
    const centerTarget = (behavior: ScrollBehavior) =>
      findTarget()?.scrollIntoView({ behavior, block: 'center' });

    // Smooth (or `auto` under reduced motion) for the common case of a visible list.
    centerTarget(getScrollBehavior());

    const target = findTarget();
    if (
      !target ||
      typeof IntersectionObserver === 'undefined' ||
      typeof ResizeObserver === 'undefined'
    ) {
      // "Viewed" cannot be observed, so start the countdown now to let the highlight clear.
      messagePaginator.scheduleMessageFocusSignalClear({ token });
      return;
    }

    // Re-center when the measured size changes, not on the observer's Nth callback: the reveal
    // (0 to full width) can coincide with the initial callback, and for a visible list that
    // callback reports no change, so the smooth scroll above is not interrupted.
    let lastWidth = listElement.clientWidth;
    let lastHeight = listElement.clientHeight;
    const relayoutObserver = new ResizeObserver(() => {
      const width = listElement.clientWidth;
      const height = listElement.clientHeight;
      if (width === lastWidth && height === lastHeight) return;
      lastWidth = width;
      lastHeight = height;
      centerTarget('auto');
    });

    const viewObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!isMessageViewed(entry, listElement.clientHeight)) return;
        messagePaginator.scheduleMessageFocusSignalClear({ token });
        viewObserver.disconnect();
        relayoutObserver.disconnect();
      },
      { root: listElement, threshold: MESSAGE_VIEWED_THRESHOLDS },
    );

    viewObserver.observe(target);
    relayoutObserver.observe(listElement);

    return () => {
      viewObserver.disconnect();
      relayoutObserver.disconnect();
    };
  }, [messageFocusSignal, listElement, messagePaginator]);

  const id = useStableId();
  const { t } = useTranslationContext();

  // A channel's list shows its empty state while it renders no messages; hidden ones
  // (`hideDeletedMessages`) count as none. A thread's list always shows its parent message, so it is
  // never an empty view.
  const showEmptyListIndicator = !isThreadList && elements.length === 0;

  // The scroll container is a named region, and a tab stop only while there is something to scroll
  // with the keyboard. Otherwise it is still focusable by click or script, so focus stays on it when
  // its content shrinks to fit it.
  const listIsScrollable = useHasVerticalOverflow(listElement);
  const scrollContainerProps = {
    'aria-label': isThreadList
      ? t('messageList.threadReplies.ariaLabel', 'Thread replies')
      : t('messageList.messages.ariaLabel', 'Messages'),
    role: 'region',
    tabIndex: listIsScrollable ? 0 : -1,
  };

  const dialogManagerId = isThreadList
    ? `message-list-dialog-manager-thread-${id}`
    : `message-list-dialog-manager-${id}`;

  return (
    <MessageListContextProvider
      value={{
        listElement,
        processedMessages: enrichedMessages,
        scrollToBottom,
      }}
    >
      <MessageTranslationViewProvider>
        <DialogManagerProvider id={dialogManagerId}>
          {!isThreadList && showUnreadMessagesNotification && (
            <UnreadMessagesNotification
              unreadCount={channelUnreadUiState?.unreadCount}
              unreadIsBelow={unreadIsBelow}
            />
          )}
          {/*todo: apply styles
            .str-chat__list {
              overflow-y: hidden;
            }

            .str-chat__infinite-scroll-paginator.str-chat__message-list-scroll {
              height: 100%;
            }
            */}
          <FloatingDateSeparator
            listElement={listElement}
            processedMessages={enrichedMessages}
            withDateSeparator={withDateSeparator}
          />
          <div
            className={clsx(messageListClass, customClasses?.threadList)}
            onScroll={onScroll}
            // The list element is the scroll container: this wrapper only while it holds the
            // empty state, otherwise the paginator below. Scrolling the wrapper to the bottom
            // would move the paginator out of view.
            ref={showEmptyListIndicator ? setListElement : undefined}
            // Around the paginator the wrapper does not scroll, but stays focusable so that focus
            // given to it while it held the empty state survives the first message.
            {...(showEmptyListIndicator ? scrollContainerProps : { tabIndex: -1 })}
          >
            {showEmptyListIndicator ? (
              <MessageListEmptyUI />
            ) : (
              <InfiniteScrollPaginator
                className='str-chat__message-list-scroll'
                data-testid='reverse-infinite-scroll'
                element={internalListElement}
                loadNextOnScrollToBottom={
                  canPaginateReplies ? loadNewerMessages : undefined
                }
                loadNextOnScrollToTop={canPaginateReplies ? loadOlderMessages : undefined}
                onScroll={onScroll}
                {...scrollContainerProps}
                {...restInternalInfiniteScrollProps}
                ref={setPaginatorElement}
                threshold={loadMoreScrollThreshold}
              >
                {threadHead}
                {isLoading && (
                  <MessageListLoadingNextPageUI
                    isLoading={props.loadingMore ?? isLoadingOlder}
                    key='loading-indicator'
                    position='top'
                  />
                )}
                <MessageListWrapper className='str-chat__ul'>
                  {elements}
                </MessageListWrapper>
                {loadingEdge === 'bottom' && (
                  <MessageListLoadingNextPageUI
                    isLoading
                    key='loading-newer-indicator'
                    position='bottom'
                  />
                )}
                <TypingIndicator
                  isMessageListScrolledToBottom={isMessageListScrolledToBottom}
                  scrollToBottom={scrollToBottom}
                />

                <div key='bottom' />
              </InfiniteScrollPaginator>
            )}
            {/* Only for messages that arrived while the reader was scrolled up. Reading an older
                  window (e.g. after a jump) is signalled by ScrollToLatestMessageButton instead. */}
            <NewMessageNotification
              newMessageCount={channelUnreadUiState?.unreadCount}
              showNotification={hasNewMessages && !isMessageListScrolledToBottom}
            />
            {/* An empty list has nothing to jump to. */}
            {messages.length > 0 && (
              <ScrollToLatestMessageButton
                isMessageListScrolledToBottom={isMessageListScrolledToBottom}
                isNotAtLatestMessageSet={hasMoreNewer && messages.length > 0}
                onClick={scrollToBottomFromNotification}
              />
            )}
          </div>
        </DialogManagerProvider>
      </MessageTranslationViewProvider>
    </MessageListContextProvider>
  );
};

type PropsDrilledToMessage =
  | 'closeReactionSelectorOnClick'
  | 'formatDate'
  | 'onMentionsClick'
  | 'onMentionsHover'
  | 'onUserClick'
  | 'onUserHover'
  | 'reactionDetailsSort'
  | 'renderText'
  // | 'retrySendMessage'
  | 'showAvatar'
  | 'sortReactions'
  | 'unsafeHTML';

// Allows any intrinsic element while keeping the div props.
type InternalPaginatorProps = Partial<
  Omit<InfiniteScrollPaginatorProps<'div'>, 'element'>
> & {
  element?: keyof React.JSX.IntrinsicElements;
};

export type MessageListProps = Partial<Pick<MessageProps, PropsDrilledToMessage>> & {
  // todo: data manipulation - should live in the paginator
  /** Computes the group style of a message from its neighbors. Defaults to `getGroupStyles`. */
  getGroupStyles?: GetGroupStyles;
  /** Groups consecutive messages from the same user. Defaults to `true`. */
  groupByUser?: boolean;
  /**
   * Unix-nanosecond timestamp (the unit of `message.created_at`): `HeaderComponent` renders after
   * the last message created before it. Defaults to the top of the list.
   */
  headerPosition?: TimestampNS;
  // todo: data manipulation - should live in MessagePaginator
  /** Hides deleted messages from the list. Defaults to `false`. */
  hideDeletedMessages?: boolean;
  /**
   * Has no effect on separators. To hide the unread marker, override `UnreadMessagesSeparator`.
   * @deprecated Use `UnreadMessagesSeparator`. Removed in the next major version.
   */
  hideNewMessageSeparator?: boolean;
  /** Overrides the default props passed to [InfiniteScrollPaginator](https://github.com/GetStream/stream-chat-react/blob/master/src/components/InfiniteScrollPaginator/InfiniteScrollPaginator.tsx) */
  internalInfiniteScrollProps?: InternalPaginatorProps;
  /**
   * Whether the next-page indicator above the messages (`ListLoadingNextPageUI`) shows while
   * the paginator is loading. Defaults to `true` while an older page loads.
   */
  loadingMore?: boolean;
  /** Maximum time (ms) between two messages for them to stay in the same group. */
  maxTimeBetweenGroupedMessages?: number;
  /** Overrides how messages are rendered into list elements. */
  renderMessages?: MessageRenderer;
  /** Computes read and delivery data for every own message, not only the last one. */
  returnAllReadData?: boolean;
  /**
   * Reviews the changes made around each message (e.g. a date separator injected before it). The
   * returned array is appended to the rendered messages in place of `changes`.
   */
  // todo: have state.pipe() API to allow modifying the state output / emission
  reviewProcessedMessage?: ProcessMessagesParams['reviewProcessedMessage'];
  /**
   * Distance (px) from the bottom within which the list counts as scrolled to the bottom, so a new
   * message scrolls it all the way down. Defaults to 200.
   */
  scrolledUpThreshold?: number;
  /**
   * Shows the unread notification whenever the `UnreadMessagesSeparator` is out of view. Defaults
   * to `false`: it shows only when the separator is scrolled above the viewport.
   */
  showUnreadNotificationAlways?: boolean;
  /** Prevents autoscrolling to the bottom on new messages. */
  suppressAutoscroll?: boolean;
  /** Injects date separators into the list. Defaults to `true`. */
  withDateSeparator?: boolean;
};

/** Renders the messages of the active channel or thread, plus the notification list. */
export const MessageList = (props: MessageListProps) => {
  const channel = useChannel();
  const thread = useThreadContext();
  const notificationTarget = useNotificationTarget();
  const {
    MessageListMainPanel = DefaultMessageListMainPanel,
    NotificationList = DefaultNotificationList,
  } = useComponentContext();

  // The panel and the notification list sit outside the keyed list: the list's state (scroll
  // position, etc.) belongs to one thread or channel and resets on a switch, but a notification's
  // countdown and entry animation have to outlive it.
  return (
    <MessageListMainPanel>
      <MessageListWithContext {...props} key={getMessageSourceKey({ channel, thread })} />
      <NotificationList panel={notificationTarget} />
    </MessageListMainPanel>
  );
};
