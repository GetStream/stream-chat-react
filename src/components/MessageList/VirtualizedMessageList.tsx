import type { RefObject } from 'react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { FloatingDateSeparator } from './FloatingDateSeparator';
import type { ComputeItemKey, VirtuosoHandle, VirtuosoProps } from 'react-virtuoso';
import { Virtuoso } from 'react-virtuoso';

import { GiphyPreviewMessage as DefaultGiphyPreviewMessage } from './GiphyPreviewMessage';
import { useLastReadData } from './hooks';
import {
  useGiphyPreview,
  useMessageSetKey,
  useNewMessageNotification,
  usePrependedMessagesCount,
  useScrollToBottomOnNewMessage,
  useShouldForceScrollToBottom,
  useUnreadMessagesNotificationVirtualized,
} from './hooks/VirtualizedMessageList';
import { useMarkRead } from './hooks/useMarkRead';
import { useScrollerViewport } from './hooks/VirtualizedMessageList/useScrollerViewport';
import { useAfterInitialLocation } from './hooks/VirtualizedMessageList/useAfterInitialLocation';
import { useStickToBottomOnGrowth } from './hooks/VirtualizedMessageList/useStickToBottomOnGrowth';
import {
  ListPositioningReporterContext,
  makePositioningReportingList,
} from './hooks/VirtualizedMessageList/positioningList';
import { useMessageFocusSignalViewed } from './hooks/VirtualizedMessageList/useMessageFocusSignalViewed';

import {
  NotificationList as DefaultNotificationList,
  useNotificationTarget,
} from '../Notifications';
import { useIncomingMessageAnnouncements } from '../Accessibility';
import { NewMessageNotification as DefaultNewMessageNotification } from './NewMessageNotification';
import { MessageListMainPanel as DefaultMessageListMainPanel } from './MessageListMainPanel';
import type {
  GetGroupStyles,
  GroupStyle,
  ProcessMessagesParams,
  RenderedMessage,
} from './utils';
import { getLastReceived, getMessageGroupStyles, processMessages } from './utils';
import { omitUndefinedProps } from './omitUndefinedProps';
import type { MessageProps } from '../Message';
import { UnreadMessagesNotification as DefaultUnreadMessagesNotification } from './UnreadMessagesNotification';
import {
  calculateFirstItemIndex,
  calculateItemIndex,
  Footer,
  Header,
  Item,
  makeItemsRenderedHandler,
  messageRenderer,
} from './VirtualizedMessageListComponents';
import { VirtualizedMessageListEmptyUI } from './ListStates';
import { VirtualizedMessageListPositioningUI as DefaultVirtualizedMessageListPositioningUI } from './VirtualizedMessageListPositioningUI';

import {
  ScrollToLatestMessageButton as DefaultScrollToLatestMessageButton,
  UnreadMessagesSeparator as DefaultUnreadMessagesSeparator,
} from '../MessageList';
import { DateSeparator as DefaultDateSeparator } from '../DateSeparator';
import { EventComponent as DefaultMessageSystem } from '../EventComponent';

import { DialogManagerProvider, useChannel, WithComponents } from '../../context';
import type { ChatContextValue } from '../../context/ChatContext';
import { useChatContext } from '../../context/ChatContext';
import type { ComponentContextValue } from '../../context/ComponentContext';
import { useComponentContext } from '../../context/ComponentContext';
import { MessageTranslationViewProvider } from '../../context/MessageTranslationViewContext';
import { VirtualizedMessageListContextProvider } from '../../context/VirtualizedMessageListContext';
import { getMessageSourceKey } from './messageSourceKey';
import { useStateStore } from '../../store';
import { useThreadContext } from '../Threads';
import { useThreadHead } from './hooks/useThreadHead';
import { useMessagePaginator } from '../../hooks';

import type {
  Channel,
  LocalMessage,
  MessageFocusSignalState,
  MessagePaginatorState,
  PaginationDirection,
  ChannelState as StreamChannelState,
  TimestampNS,
  UnreadSnapshotState,
  UserResponse,
} from 'stream-chat';
import type { UnknownType } from '../../types/types';
import { useCanPaginateReplies } from './hooks/useCanPaginateReplies';
import type { ListEdge } from '../ListStates';
import { useStableId } from '../UtilityComponents/useStableId';
import { useLastDeliveredData } from './hooks/useLastDeliveredData';
import { useLastOwnMessage } from './hooks/useLastOwnMessage';

type PropsDrilledToMessage =
  | 'formatDate'
  | 'onMentionsClick'
  | 'onMentionsHover'
  | 'onUserClick'
  | 'onUserHover'
  | 'reactionDetailsSort'
  | 'renderText'
  | 'showAvatar'
  | 'sortReactions'
  | 'unsafeHTML';

type VirtualizedMessageListPropsForContext =
  | PropsDrilledToMessage
  | 'closeReactionSelectorOnClick'
  | 'customMessageRenderer'
  | 'groupByUser'
  | 'returnAllReadData';

/** Virtuoso `context`, handed to the components and callbacks that Virtuoso invokes. */
export type VirtuosoContext = Required<
  Pick<
    ComponentContextValue,
    'DateSeparator' | 'MessageSystem' | 'UnreadMessagesSeparator'
  >
> &
  Pick<VirtualizedMessageListProps, VirtualizedMessageListPropsForContext> &
  Pick<ChatContextValue, 'customClasses'> & {
    channel: Channel;
    /** The thread parent message rendered above the replies, or null outside a thread. */
    head: React.ReactElement | null;
    lastReceivedMessageId: string | null | undefined;
    /** The edge where a page loads, if one does. The SDK's list always sets it. */
    loadingEdge?: ListEdge;
    /**
     * The paginator is loading: a page at either edge, or a jump to a message. The SDK's own
     * components read `loadingEdge` instead.
     */
    loadingMore: boolean;
    /** Maps a message ID to its position in a group of consecutive messages from one user. */
    messageGroupStyles: Record<string, GroupStyle>;
    /** Number of messages prepended to the first page, used to compute virtual indexes. */
    numItemsPrepended: number;
    /** Maps the ID of each own message to the users it was delivered to. */
    ownMessagesDeliveredToOthers: Record<string, UserResponse[]>;
    /** Maps the ID of each own message to the users who read it. */
    ownMessagesReadByOthers: Record<string, UserResponse[]>;
    /**
     * The messages with date separators inserted and, when configured, deleted messages and the
     * giphy preview left out.
     */
    processedMessages: RenderedMessage[];
    virtuosoRef: RefObject<VirtuosoHandle | null>;
    lastOwnMessage?: LocalMessage;
    firstUnreadMessageId: string | null;
    /** Unix nanoseconds, as `messagePaginator.unreadStateSnapshot.lastReadAt` carries it. */
    lastReadDate: TimestampNS | null;
    lastReadMessageId: string | null;
    unreadMessageCount: number;
    /** ID of the message targeted by the paginator's focus signal. */
    focusedMessageId?: string | null;
  };

type VirtualizedMessageListWithContextProps = VirtualizedMessageListProps & {
  channel: Channel;
  read?: StreamChannelState['read'];
};

const channelReadSelector = (nextValue: { read: StreamChannelState['read'] }) => ({
  read: nextValue.read,
});

function captureResizeObserverExceededError(e: ErrorEvent) {
  if (
    e.message === 'ResizeObserver loop completed with undelivered notifications.' ||
    e.message === 'ResizeObserver loop limit exceeded'
  ) {
    e.stopImmediatePropagation();
  }
}

function useCaptureResizeObserverExceededError() {
  useEffect(() => {
    window.addEventListener('error', captureResizeObserverExceededError);
    return () => {
      window.removeEventListener('error', captureResizeObserverExceededError);
    };
  }, []);
}

function fractionalItemSize(element: HTMLElement) {
  return element.getBoundingClientRect().height;
}

function findMessageIndex(messages: RenderedMessage[], id: string) {
  return messages.findIndex((message) => message.id === id);
}

function calculateInitialTopMostItemIndex(
  messages: RenderedMessage[],
  focusedMessageId: string | undefined,
) {
  if (focusedMessageId) {
    const index = findMessageIndex(messages, focusedMessageId);
    if (index !== -1) {
      return { align: 'center', index } as const;
    }
  }
  // A bare index aligns the row's top to the viewport top, which leaves a last message taller than
  // the list hanging below the fold. Anchoring its end opens the list at the true bottom.
  return { align: 'end', index: messages.length - 1 } as const;
}

const unreadStateSnapshotSelector = (state: UnreadSnapshotState) => state;
const messageFocusSignalSelector = (state: MessageFocusSignalState) => ({
  messageFocusSignal: state.signal,
});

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

const VirtualizedMessageListWithContext = (
  props: VirtualizedMessageListWithContextProps,
) => {
  const {
    additionalVirtuosoProps = {},
    channel,
    closeReactionSelectorOnClick,
    customMessageRenderer,
    formatDate,
    getGroupStyles,
    groupByUser = false,
    hideDeletedMessages = false,
    hideNewMessageSeparator = false,
    maxTimeBetweenGroupedMessages,
    onMentionsClick,
    onMentionsHover,
    onUserClick,
    onUserHover,
    reactionDetailsSort,
    renderText,
    returnAllReadData = false,
    reviewProcessedMessage,
    scrollToLatestMessageOnFocus = false,
    separateGiphyPreview = false,
    showAvatar,
    showUnreadNotificationAlways,
    sortReactions,
    stickToBottomScrollBehavior = 'smooth',
    suppressAutoscroll: suppressAutoscrollFromProps = false,
    unsafeHTML,
    withDateSeparator = false,
  } = props;
  const thread = useThreadContext();
  const isThreadList = !!thread;
  // The list-wide props every message gets, the thread's parent message and the separate giphy
  // preview included.
  const messageProps: Pick<
    VirtualizedMessageListProps,
    PropsDrilledToMessage | 'closeReactionSelectorOnClick'
  > = {
    closeReactionSelectorOnClick,
    formatDate,
    onMentionsClick,
    onMentionsHover,
    onUserClick,
    onUserHover,
    reactionDetailsSort,
    renderText,
    showAvatar,
    sortReactions,
    unsafeHTML,
  };
  const threadHead = useThreadHead(messageProps);

  const { components: virtuosoComponentsFromProps, ...overridingVirtuosoProps } =
    additionalVirtuosoProps;

  // Keeps react-virtuoso's ResizeObserver loop errors from reaching Sentry or other trackers.
  useCaptureResizeObserverExceededError();

  const {
    DateSeparator = DefaultDateSeparator,
    GiphyPreviewMessage = DefaultGiphyPreviewMessage,
    MessageSystem = DefaultMessageSystem,
    NewMessageNotification = DefaultNewMessageNotification,
    ScrollToLatestMessageButton = DefaultScrollToLatestMessageButton,
    TypingIndicator,
    UnreadMessagesNotification = DefaultUnreadMessagesNotification,
    UnreadMessagesSeparator = DefaultUnreadMessagesSeparator,
    // `null` renders nothing; the default applies only to an unset key.
    VirtualizedMessageListPositioningUI = DefaultVirtualizedMessageListPositioningUI,
    VirtualMessage,
  } = useComponentContext();
  // `VirtualMessage` overrides `MessageUI` through this subtree's `ComponentContext`. Memoized so
  // consumers below do not get a new value each render.
  const virtualMessageOverrides = useMemo(
    () => ({ MessageUI: VirtualMessage }),
    [VirtualMessage],
  );

  const { client, customClasses } = useChatContext();
  const messagePaginator = useMessagePaginator();

  const { hasMoreNewer, isLoading, loadingEdge, messages } = useStateStore(
    messagePaginator.state,
    messagePaginatorStateSelector,
  );
  const suppressAutoscroll = suppressAutoscrollFromProps || loadingEdge === 'top';
  const { messageFocusSignal } = useStateStore(
    messagePaginator.messageFocusSignal,
    messageFocusSignalSelector,
  );

  const channelUnreadUiState = useStateStore(
    messagePaginator.unreadStateSnapshot,
    unreadStateSnapshotSelector,
  );
  const focusedMessageId = messageFocusSignal?.messageId;

  const virtuoso = useRef<VirtuosoHandle>(null);
  const virtualListRef = useRef<HTMLDivElement>(null);

  const lastRead = useMemo(() => channel.lastRead?.(), [channel]);

  const {
    show: showUnreadMessagesNotification,
    toggleShowUnreadMessagesNotification,
    unreadIsBelow,
  } = useUnreadMessagesNotificationVirtualized({
    showAlways: !!showUnreadNotificationAlways,
  });

  const { giphyPreviewMessage, setGiphyPreviewMessage } =
    useGiphyPreview(separateGiphyPreview);

  const processedMessages = useMemo(() => {
    if (typeof messages === 'undefined') {
      return [];
    }

    if (
      !withDateSeparator &&
      !hideDeletedMessages &&
      hideNewMessageSeparator &&
      !separateGiphyPreview
    ) {
      return messages;
    }

    return processMessages({
      hideDeletedMessages,
      hideNewMessageSeparator,
      lastRead,
      messages,
      reviewProcessedMessage,
      setGiphyPreviewMessage,
      userId: client.userID || '',
      withDateSeparator,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    withDateSeparator,
    hideDeletedMessages,
    hideNewMessageSeparator,
    lastRead,
    messages,
    messages?.length,
    client.userID,
  ]);

  // Virtuoso's `itemsRendered` is set at render time, while `FloatingDateSeparator` is a child that
  // owns the actual handler and assigns it to this ref.
  const floatingDateItemsRenderedRef = useRef<
    ((rendered: RenderedMessage[]) => void) | null
  >(null);

  const lastOwnMessage = useLastOwnMessage({ messages, ownUserId: client.user?.id });

  const ownMessagesReadByOthers = useLastReadData({
    channel,
    lastOwnMessage,
    messages: messages || [],
    returnAllReadData,
  });

  const ownMessagesDeliveredToOthers = useLastDeliveredData({
    channel,
    lastOwnMessage,
    messages: messages || [],
    returnAllReadData,
  });

  const lastReceivedMessageId = useMemo(
    () => getLastReceived(processedMessages),
    [processedMessages],
  );

  const messageGroupStyles = useMemo(
    () =>
      getMessageGroupStyles({
        getGroupStyles,
        groupByUser,
        maxTimeBetweenGroupedMessages,
        messages: processedMessages,
      }),
    [getGroupStyles, groupByUser, maxTimeBetweenGroupedMessages, processedMessages],
  );

  const {
    atBottom,
    isMessageListScrolledToBottom,
    newMessagesNotification,
    setIsMessageListScrolledToBottom,
    setNewMessagesNotification,
  } = useNewMessageNotification(processedMessages, client.userID);

  const { handleScrollerRef, isAtTrueBottom, remeasure, threshold } =
    useScrollerViewport();

  // `scrollerRef` and `totalListHeightChanged` are composed with the integrator's and applied after
  // the `additionalVirtuosoProps` spread, so an override cannot switch the measurement off.
  const {
    customScrollParent,
    scrollerRef: scrollerRefFromProps,
    totalListHeightChanged: totalListHeightChangedFromProps,
    useWindowScroll,
  } = overridingVirtuosoProps;

  // Virtuoso's window-scroll path never calls the supplied `scrollerRef` (it passes its own no-op),
  // so in these two modes the hook must be told what to measure. Otherwise the thresholds stay at
  // their full-height defaults and the true-bottom check always answers "yes".
  useEffect(() => {
    if (!useWindowScroll && !customScrollParent) return;
    handleScrollerRef(customScrollParent ?? window);
  }, [customScrollParent, handleScrollerRef, useWindowScroll]);

  const [scrollerElement, setScrollerElement] = useState<HTMLElement | Window | null>(
    null,
  );

  const scrollerRef = useCallback(
    (element: HTMLElement | Window | null) => {
      handleScrollerRef(element);
      setScrollerElement(element);
      scrollerRefFromProps?.(element);
    },
    [handleScrollerRef, scrollerRefFromProps],
  );

  // The element whose scrolling shows the floating date. In the window-scroll modes Virtuoso never
  // calls `scrollerRef`, so the scroll parent is named directly. In those modes the floating date is
  // not pinned to the scroller's top edge, so its placement there is best-effort.
  const floatingDateScrollElement =
    customScrollParent ??
    (useWindowScroll && typeof window !== 'undefined' ? window : scrollerElement);

  // Content can grow without the scroller resizing or scrolling (e.g. an avatar or image loading
  // late), which moves the true bottom without firing either event the hook observes.
  // A reader at the bottom stays there while the content grows (an image loading, a reply
  // streaming in, messages measuring taller than estimated). In an older window that is what lets
  // a scroll to its end reach the end, and so load the next newer page, when the revealed messages
  // measure taller; the page that loads is not followed. Neither are new messages with
  // `suppressAutoscroll`, nor with an integrator's `followOutput`: Virtuoso applies that one, and
  // the SDK cannot know what a callback would answer. A custom scroll parent is the integrator's.
  // Whether Virtuoso keeps the item list hidden while it positions it, as the list reports it.
  const listHiddenRef = useRef(false);
  const { messageSetKey } = useMessageSetKey({
    focusSignal: messageFocusSignal,
    messages,
  });

  const followOutputFromProps = additionalVirtuosoProps.followOutput;
  const stickToBottomOnGrowth = useStickToBottomOnGrowth({
    followNewItems:
      !hasMoreNewer && !suppressAutoscroll && followOutputFromProps === undefined,
    itemCount: processedMessages.length,
    listHiddenRef,
    listKey: messageSetKey,
    scroller: customScrollParent ? null : scrollerElement,
    threshold,
  });

  const totalListHeightChanged = useCallback(
    (height: number) => {
      remeasure();
      stickToBottomOnGrowth(height);
      totalListHeightChangedFromProps?.(height);
    },
    [remeasure, stickToBottomOnGrowth, totalListHeightChangedFromProps],
  );

  useMarkRead({
    hasMoreNewer,
    // Virtuoso's at-bottom flag has a threshold, so on a short list it reads true while part of the
    // last message is still clipped. Marking a channel read needs the stricter signal.
    isAtTrueBottom,
    isMessageListScrolledToBottom,
    messageListIsThread: isThreadList,
  });

  useIncomingMessageAnnouncements({
    activeThreadId: thread?.id,
    channel,
    ownUserId: channel.getClient().user?.id,
    threadList: isThreadList,
  });

  const scrollToBottom = useCallback(async () => {
    if (messagePaginator.hasMoreHead) {
      await messagePaginator.jumpToTheLatestMessage();
    } else if (virtuoso.current) {
      // Without `align: 'end'` a last message taller than the viewport lands with its bottom
      // clipped.
      virtuoso.current.scrollToIndex({
        align: 'end',
        index: processedMessages.length - 1,
      });
    }

    setNewMessagesNotification(false);
  }, [
    messagePaginator,
    virtuoso,
    processedMessages,
    setNewMessagesNotification,
    // `processedMessages` can be rebuilt with a new identity, hence the `.length` dependency.
    // processedMessages.length,
  ]);

  useScrollToBottomOnNewMessage({
    messages,
    scrollToBottom,
    scrollToLatestMessageOnFocus,
  });

  const numItemsPrepended = usePrependedMessagesCount(
    processedMessages,
    withDateSeparator,
  );

  const shouldForceScrollToBottom = useShouldForceScrollToBottom(
    processedMessages,
    client.userID,
  );

  const handleItemsRendered = useMemo(
    () =>
      makeItemsRenderedHandler(
        [
          toggleShowUnreadMessagesNotification,
          (rendered) => floatingDateItemsRenderedRef.current?.(rendered),
        ],
        processedMessages,
      ),
    [processedMessages, toggleShowUnreadMessagesNotification],
  );
  // react-virtuoso 4 also scrolls to the bottom on its own when an item grows or the viewport
  // shrinks, whenever `followOutput` is anything but `false`, without asking the function. So when
  // the list must not follow (an older window, suppressed autoscroll) it gets a literal `false`.
  const isFollowingOutput = !messagePaginator.hasMoreHead && !suppressAutoscroll;
  const followOutput = (isAtBottom: boolean) => {
    if (messagePaginator.hasMoreHead || suppressAutoscroll) {
      return false;
    }

    if (shouldForceScrollToBottom()) {
      return isAtBottom ? stickToBottomScrollBehavior : 'auto';
    }
    // A message from another user arrived: only follow when already at the bottom.
    return isAtBottom ? stickToBottomScrollBehavior : false;
  };

  const computeItemKey = useCallback<ComputeItemKey<UnknownType, VirtuosoContext>>(
    // While the messages change under it, Virtuoso can ask for an index the list no longer has for
    // one pass; the index stands in until it catches up.
    (index, _, { numItemsPrepended, processedMessages }) =>
      processedMessages[calculateItemIndex(index, numItemsPrepended)]?.id ??
      `missing-${index}`,
    [],
  );

  const canPaginateReplies = useCanPaginateReplies();

  // Loading a page from an edge Virtuoso reports while it still positions the list would load the
  // wrong page: these run once the list is shown (see useAfterInitialLocation), against the edge
  // state Virtuoso reported last.
  const atTopRef = useRef(false);
  // The same, as state, for what renders while the list is hidden.
  const [isListHidden, setIsListHidden] = useState(false);
  const reportListHidden = useCallback((hidden: boolean) => {
    listHiddenRef.current = hidden;
    setIsListHidden(hidden);
  }, []);
  const ListFromProps = virtuosoComponentsFromProps?.List;
  const List = useMemo(
    () => makePositioningReportingList(ListFromProps),
    [ListFromProps],
  );
  const afterInitialLocationAtTop = useAfterInitialLocation(listHiddenRef, messageSetKey);
  const afterInitialLocationAtBottom = useAfterInitialLocation(
    listHiddenRef,
    messageSetKey,
  );

  const atBottomStateChange = (isAtBottom: boolean) => {
    atBottom.current = isAtBottom;
    setIsMessageListScrolledToBottom(isAtBottom);

    if (isAtBottom) {
      // An empty thread is at both ends at once, so Virtuoso reports both on mount;
      // `canPaginateReplies` keeps that from becoming a request.
      if (canPaginateReplies) {
        afterInitialLocationAtBottom(() => {
          if (atBottom.current) void messagePaginator.toHead();
        });
      }
      setNewMessagesNotification?.(false);
    }
  };
  const atTopStateChange = (isAtTop: boolean) => {
    atTopRef.current = isAtTop;
    if (!isAtTop || !canPaginateReplies) return;
    afterInitialLocationAtTop(() => {
      if (atTopRef.current) void messagePaginator.toTail();
    });
  };

  const focusViewedSignalRef = useMessageFocusSignalViewed({
    containerRef: virtualListRef,
    isMessageInList:
      !!focusedMessageId && findMessageIndex(processedMessages, focusedMessageId) !== -1,
    messageFocusSignal,
    messagePaginator,
    scrollElement: floatingDateScrollElement,
  });

  // Brings the focused message into view, again whenever the list changes (its page loads, the
  // list remounts for the new message set), until the reader has viewed it. After that the reader
  // may scroll away, and later changes of the list must not pull them back.
  useEffect(() => {
    let scrollTimeout: ReturnType<typeof setTimeout>;
    if (messageFocusSignal && focusViewedSignalRef.current !== messageFocusSignal) {
      const index = findMessageIndex(processedMessages, messageFocusSignal.messageId);
      if (index !== -1) {
        scrollTimeout = setTimeout(() => {
          virtuoso.current?.scrollToIndex({ align: 'center', index });
        }, 0);
      }
    }
    return () => {
      clearTimeout(scrollTimeout);
    };
  }, [focusViewedSignalRef, messageFocusSignal, processedMessages]);

  const id = useStableId();

  const dialogManagerId = isThreadList
    ? `virtualized-message-list-dialog-manager-thread-${id}`
    : `virtualized-message-list-dialog-manager-${id}`;

  const list = (
    <VirtualizedMessageListContextProvider value={{ scrollToBottom }}>
      <MessageTranslationViewProvider>
        <DialogManagerProvider id={dialogManagerId}>
          {!isThreadList && showUnreadMessagesNotification && (
            <UnreadMessagesNotification
              unreadCount={channelUnreadUiState?.unreadCount}
              unreadIsBelow={unreadIsBelow}
            />
          )}
          <div
            aria-busy={isListHidden || undefined}
            className={customClasses?.virtualizedMessageList || 'str-chat__virtual-list'}
            ref={virtualListRef}
          >
            <FloatingDateSeparator
              itemsRenderedRef={floatingDateItemsRenderedRef}
              processedMessages={processedMessages}
              scrollElement={floatingDateScrollElement}
              withDateSeparator={withDateSeparator}
            />
            <ListPositioningReporterContext.Provider value={reportListHidden}>
              <Virtuoso<UnknownType, VirtuosoContext>
                atBottomStateChange={atBottomStateChange}
                atBottomThreshold={threshold}
                atTopStateChange={atTopStateChange}
                atTopThreshold={threshold}
                className='str-chat__message-list-scroll'
                components={{
                  EmptyPlaceholder: VirtualizedMessageListEmptyUI,
                  Footer,
                  Header,
                  Item,
                  ...virtuosoComponentsFromProps,
                  List,
                }}
                computeItemKey={computeItemKey}
                context={{
                  ...messageProps,
                  channel,
                  customClasses,
                  customMessageRenderer,
                  DateSeparator,
                  firstUnreadMessageId: channelUnreadUiState?.firstUnreadMessageId,
                  focusedMessageId,
                  groupByUser,
                  head: threadHead,
                  lastOwnMessage,
                  lastReadDate: channelUnreadUiState?.lastReadAt,
                  lastReadMessageId: channelUnreadUiState?.lastReadMessageId,
                  lastReceivedMessageId,
                  loadingEdge,
                  loadingMore: isLoading,
                  messageGroupStyles,
                  MessageSystem,
                  numItemsPrepended,
                  ownMessagesDeliveredToOthers,
                  ownMessagesReadByOthers,
                  processedMessages,
                  returnAllReadData,
                  unreadMessageCount: channelUnreadUiState?.unreadCount,
                  UnreadMessagesSeparator,
                  virtuosoRef: virtuoso,
                }}
                firstItemIndex={calculateFirstItemIndex(numItemsPrepended)}
                followOutput={isFollowingOutput ? followOutput : false}
                increaseViewportBy={{ bottom: 200, top: 0 }}
                initialTopMostItemIndex={calculateInitialTopMostItemIndex(
                  processedMessages,
                  focusedMessageId,
                )}
                itemContent={messageRenderer}
                itemSize={fractionalItemSize}
                itemsRendered={handleItemsRendered}
                key={messageSetKey}
                ref={virtuoso}
                style={{ overflowX: 'hidden' }}
                totalCount={processedMessages.length}
                {...overridingVirtuosoProps}
                scrollerRef={scrollerRef}
                totalListHeightChanged={totalListHeightChanged}
              />
            </ListPositioningReporterContext.Provider>
            {/* Virtuoso keeps the list hidden while it positions it (opening the list, a jump). The
                container covers the list and lets input through, so a slot that stays rendered (a
                cover faded out, say) never blocks clicks or scrolling. */}
            {VirtualizedMessageListPositioningUI && (
              <div className='str-chat__virtual-list__positioning'>
                <VirtualizedMessageListPositioningUI isPositioning={isListHidden} />
              </div>
            )}
            {/* Only for messages that arrived while the reader was scrolled up. Reading an older
                  window (e.g. after a jump) is signalled by ScrollToLatestMessageButton instead. */}
            <NewMessageNotification
              newMessageCount={channelUnreadUiState?.unreadCount}
              showNotification={newMessagesNotification && !isMessageListScrolledToBottom}
            />
            {/* An empty list has nothing to jump to but can report "not at bottom". */}
            {messages.length > 0 && (
              <ScrollToLatestMessageButton
                isMessageListScrolledToBottom={isMessageListScrolledToBottom}
                isNotAtLatestMessageSet={hasMoreNewer && messages.length > 0}
                onClick={scrollToBottom}
              />
            )}
          </div>
        </DialogManagerProvider>
        {TypingIndicator && (
          <TypingIndicator
            isMessageListScrolledToBottom={isMessageListScrolledToBottom}
            scrollToBottom={scrollToBottom}
          />
        )}
        {giphyPreviewMessage && (
          <GiphyPreviewMessage
            {...omitUndefinedProps(messageProps)}
            message={giphyPreviewMessage}
          />
        )}
      </MessageTranslationViewProvider>
    </VirtualizedMessageListContextProvider>
  );

  // Only wrap when there is something to override, so the common case adds no provider.
  return VirtualMessage ? (
    <WithComponents overrides={virtualMessageOverrides}>{list}</WithComponents>
  ) : (
    list
  );
};

export type VirtualizedMessageListProps = Partial<
  Pick<MessageProps, PropsDrilledToMessage>
> & {
  /** Props passed to the underlying [`react-virtuoso`](https://virtuoso.dev/virtuoso-api-reference/). */
  additionalVirtuosoProps?: VirtuosoProps<UnknownType, VirtuosoContext>;
  /** Closes the reaction selector after a reaction is picked. */
  closeReactionSelectorOnClick?: boolean;
  /** Replaces the default item renderer, so the props that renderer reads are ignored. */
  customMessageRenderer?: (
    messageList: RenderedMessage[],
    index: number,
  ) => React.ReactElement;
  /** Computes the group style of a message from its neighbors. Defaults to `getGroupStyles`. */
  getGroupStyles?: GetGroupStyles;
  /** Groups consecutive messages from the same user. Defaults to `false`. */
  groupByUser?: boolean;
  /** Hides deleted messages from the list. Defaults to `false`. */
  hideDeletedMessages?: boolean;
  /**
   * Has no effect on separators. To hide the unread marker, override `UnreadMessagesSeparator`.
   * @deprecated Use `UnreadMessagesSeparator`. Removed in the next major version.
   */
  hideNewMessageSeparator?: boolean;
  /** Maximum time (ms) between two messages for them to stay in the same group. */
  maxTimeBetweenGroupedMessages?: number;
  /** Computes read and delivery data for every own message, not only the last one. */
  returnAllReadData?: boolean;
  /**
   * Reviews the changes made around each message (e.g. a date separator injected before it). The
   * returned array is appended to the rendered messages in place of `changes`.
   */
  reviewProcessedMessage?: ProcessMessagesParams['reviewProcessedMessage'];
  /**
   * Scrolls to the latest message when the window regains focus, if the messages changed while it
   * was blurred. Defaults to `false`.
   */
  scrollToLatestMessageOnFocus?: boolean;
  /**
   * Renders the Giphy preview as a separate component after the list instead of inline. Defaults
   * to `false`.
   */
  separateGiphyPreview?: boolean;
  /**
   * Shows the unread notification whenever the `UnreadMessagesSeparator` is out of view. Defaults
   * to `false`: it shows only when the separator is scrolled above the viewport.
   */
  showUnreadNotificationAlways?: boolean;
  /**
   * `scrollTo` behavior when new messages arrive while at the bottom: `'smooth'` for regular
   * channels, `'auto'` (instant) for high throughput. Defaults to `'smooth'`.
   */
  stickToBottomScrollBehavior?: 'smooth' | 'auto';
  /** Prevents autoscrolling to the bottom on new messages. */
  suppressAutoscroll?: boolean;
  /** Injects date separators into the list. Defaults to `false`. */
  withDateSeparator?: boolean;
};

/** Renders the messages of the active channel or thread in a virtualized list. */
export function VirtualizedMessageList(props: VirtualizedMessageListProps) {
  const channel = useChannel();
  const thread = useThreadContext();
  const notificationTarget = useNotificationTarget();
  const {
    MessageListMainPanel = DefaultMessageListMainPanel,
    NotificationList = DefaultNotificationList,
  } = useComponentContext();

  const { read } = useStateStore(channel?.state, channelReadSelector) ?? {};

  // The panel and the notification list sit outside the keyed list so a notification survives a
  // switch.
  // todo: finalize the props shape for VirtualizedMessageList
  return (
    <MessageListMainPanel>
      <VirtualizedMessageListWithContext
        channel={channel}
        // The list's local state (Virtuoso's scroll offset above all) belongs to one thread or
        // channel and resets on a switch.
        key={getMessageSourceKey({ channel, thread })}
        read={read}
        {...props}
      />
      <NotificationList panel={notificationTarget} />
    </MessageListMainPanel>
  );
}
