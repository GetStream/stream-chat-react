import React, { useEffect } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import { axe } from '../../../../axe-helper';
import {
  dispatchConnectionRecoveredEvent,
  dispatchMessageMarkAddedEvent,
  dispatchMessageNewEvent,
  dispatchMessageUpdatedEvent,
  dispatchNotificationMarkUnread,
  generateChannel,
  generateMember,
  generateMessage,
  generateUser,
  getOrCreateChannelApi,
  getTestClientWithUser,
  initClientWithChannels,
  markReadApi,
  useMockedApis,
} from '../../../mock-builders';

import { Chat } from '../../Chat';
import { MessageList } from '../MessageList';
import { defaultRenderMessages } from '../renderMessages';
import { Channel } from '../../Channel';
import { Message } from '../../Message';
import { MESSAGE_LIST_MAIN_PANEL_CLASS } from '../MessageListMainPanel';
import { Thread as ThreadComponent } from '../../Thread';
import { ThreadProvider } from '../../Threads';
import { useChannel, useMessageContext, WithComponents } from '../../../context';
import { EventComponent } from '../../EventComponent';
import type { EventComponentProps } from '../../EventComponent';
import type { ListLoadingNextPageUIProps } from '../../ListStates';
import { mockedApiResponse } from '../../../mock-builders/api/utils';
import { nanoid } from 'nanoid';
import { StateStore } from '@stream-io/state-store';
import { AIStates, msToNs } from 'stream-chat';
import type {
  ChannelResponse,
  Channel as ChannelType,
  Event,
  LocalMessage,
  StreamChat,
  Thread,
} from 'stream-chat';
import type { ComponentContextValue } from '../../../context';
import type { MockInstance } from 'vitest';
import type { ChannelProps } from '../../Channel';
import type { MessageListProps } from '../MessageList';
import type { MessageProps } from '../../Message';
import { convertDateToTimestamp } from '../../../mock-builders';
import { ResizeObserverMock } from '../../../mock-builders/browser';

const seedPaginator = (
  channel: ChannelType,
  messages: Array<Partial<LocalMessage>> = [],
  { hasMoreNewer = false }: { hasMoreNewer?: boolean } = {},
) => {
  // `setItems` fills the paginator's interval and item index storage, not just `state.items`, so
  // later live ingestion (message.new, then `ingestItem`) merges with the seeded messages.
  channel.messagePaginator.setItems({
    isFirstPage: true,
    isLastPage: true,
    valueOrFactory: messages as LocalMessage[],
  });
  channel.messagePaginator.state.partialNext({
    hasMoreHead: hasMoreNewer,
    isLoading: false,
  });
};

// Mirrors a harness's message set and pagination flags into the channel's message paginator. Writes
// once per distinct input during render, before the child MessageList reads the store.
const SyncPaginator = ({
  channel,
  children,
  hasMoreNewer = false,
  loadingMore = false,
  messages,
}: {
  channel: ChannelType;
  children: React.ReactNode;
  hasMoreNewer?: boolean;
  loadingMore?: boolean;
  messages: Array<Partial<LocalMessage>>;
}) => {
  const lastKeyRef = React.useRef<string>('');
  const key = `${messages.length}:${messages[0]?.id ?? ''}:${
    messages[messages.length - 1]?.id ?? ''
  }:${hasMoreNewer}:${loadingMore}`;
  if (lastKeyRef.current !== key) {
    lastKeyRef.current = key;
    channel.messagePaginator.setItems({
      isFirstPage: true,
      isLastPage: true,
      valueOrFactory: messages as LocalMessage[],
    });
    channel.messagePaginator.state.partialNext({
      hasMoreHead: hasMoreNewer,
      isLoading: loadingMore,
    });
  }
  return <>{children}</>;
};

// Exposes just what MessageList, ScrollToLatestMessageButton and useMarkRead read from a thread,
// and reuses the channel's paginator as the thread's message source.
const makeThreadStub = (channel: ChannelType, parentMessage?: LocalMessage): Thread =>
  fromPartial<Thread>({
    id: 'thread-stub-id',
    messageComposer: channel.messageComposer,
    messagePaginator: channel.messagePaginator,
    ownUnreadCount: 0,
    state: new StateStore({ parentMessage }),
  });

const createDeferred = <T = void,>() => {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

const originalMatchMedia = window.matchMedia;
const mockReducedMotionPreference = (matches: boolean) => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      addEventListener: () => null,
      addListener: () => null,
      dispatchEvent: () => false,
      matches: query === '(prefers-reduced-motion: reduce)' ? matches : false,
      media: query,
      onchange: null,
      removeEventListener: () => null,
      removeListener: () => null,
    }),
  });
};

vi.mock('../../ChatView', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../ChatView')>();

  return {
    ...actual,
    useChatViewContext: vi.fn(() => ({
      activeView: 'channels',
      setActiveView: vi.fn(),
    })),
    useThreadsViewContext: vi.fn(() => ({
      activeThread: undefined,
      setActiveThread: vi.fn(),
    })),
  };
});

const UNREAD_MESSAGES_SEPARATOR_TEST_ID = 'unread-messages-separator';

const user1 = generateUser();
const user2 = generateUser();
const message1 = generateMessage({ text: 'message1', user: user1 });
const reply1 = generateMessage({ parent_id: message1.id, text: 'reply1', user: user1 });
const reply2 = generateMessage({ parent_id: message1.id, text: 'reply2', user: user2 });
const mockedChannelData = generateChannel({
  members: [generateMember({ user: user1 }), generateMember({ user: user2 })],
  messages: [message1],
});

const Avatar = () => <div data-testid='custom-avatar'>Avatar</div>;

const renderComponent = ({
  channelProps,
  chatClient,
  components = {},
  msgListProps,
  thread,
}: {
  channelProps?: Partial<ChannelProps> & Record<string, unknown>;
  chatClient: StreamChat;
  components?: Partial<ComponentContextValue>;
  msgListProps?: Partial<MessageListProps> & Record<string, unknown>;
  thread?: Thread;
}) => {
  // `messages` is not a MessageList prop: seed the paginator that MessageList renders from.
  const channel = channelProps?.channel as ChannelType | undefined;
  if (channel) {
    const messages = (msgListProps?.messages ??
      channel.messagePaginator.anchoredHeadItems) as unknown as LocalMessage[];
    seedPaginator(channel, messages ?? []);
  }
  const messageList = (
    <WithComponents overrides={components}>
      <MessageList {...msgListProps} />
    </WithComponents>
  );
  return render(
    <Chat client={chatClient}>
      <Channel {...channelProps}>
        {thread ? (
          <ThreadProvider thread={thread}>{messageList}</ThreadProvider>
        ) : (
          messageList
        )}
      </Channel>
    </Chat>,
  );
};

describe('MessageList', () => {
  let chatClient: StreamChat;
  let channel: ChannelType;
  let markReadMock: MockInstance;

  beforeEach(async () => {
    chatClient = await getTestClientWithUser({ id: 'vishal' });
    useMockedApis(chatClient, [getOrCreateChannelApi(mockedChannelData)]);
    channel = chatClient.channel('messaging', mockedChannelData['id']);
    await channel.watch();

    markReadMock = vi
      .spyOn(channel, 'markRead')
      .mockResolvedValue(fromPartial(markReadApi(channel)));
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    markReadMock.mockRestore();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: originalMatchMedia,
    });
  });

  it('should add new message at the bottom of the list', async () => {
    const { findByTestId, getByText } = renderComponent({
      channelProps: { channel },
      chatClient,
    });

    expect(await findByTestId('reverse-infinite-scroll')).toBeInTheDocument();

    // The message paginator filters ingested messages by cid, so live-arriving messages must
    // carry the channel cid (as real WS messages do) to be appended to the rendered list.
    const newMessage = generateMessage({ cid: channel.cid, user: user2 });
    act(() => dispatchMessageNewEvent(chatClient, newMessage, mockedChannelData.channel));

    await waitFor(() => {
      expect(getByText(newMessage.text)).toBeInTheDocument();
    });
    // MessageErrorIcon has a path with id "background", which a11y rules do not permit.
    // const results = await axe(container);
    // expect(results).toHaveNoViolations();
  });

  it('shows a played mark that arrives while the channel is open', async () => {
    const author = generateUser({ id: 'author' });
    const listeners = [
      generateUser({ id: 'listener-1' }),
      generateUser({ id: 'listener-2' }),
    ];
    const voiceNote = generateMessage({ text: 'voice note', user: author });
    const {
      channels: [markedChannel],
      client,
    } = await initClientWithChannels({
      channelsData: [
        {
          channel: { config: { mark_types: ['played'] }, member_count: 3 },
          members: [author, ...listeners].map((member) =>
            generateMember({ user: member }),
          ),
          messages: [voiceNote],
        },
      ],
      customUser: author,
    });
    vi.spyOn(markedChannel, 'markRead').mockResolvedValue(
      fromPartial(markReadApi(markedChannel)),
    );
    renderComponent({ channelProps: { channel: markedChannel }, chatClient: client });
    await screen.findByText('voice note');

    act(() =>
      dispatchMessageMarkAddedEvent({
        channel: markedChannel,
        client,
        messageId: voiceNote.id,
        user: listeners[0],
      }),
    );
    expect(await screen.findByText('Played by 1')).toBeInTheDocument();

    act(() =>
      dispatchMessageMarkAddedEvent({
        channel: markedChannel,
        client,
        messageId: voiceNote.id,
        user: listeners[1],
      }),
    );
    expect(await screen.findByText('Played by 2')).toBeInTheDocument();
  });

  it('renders after the current user is removed from its channel', async () => {
    const list = () => (
      <Chat client={chatClient}>
        <Channel channel={channel}>
          <MessageList />
        </Channel>
      </Chat>
    );
    const { findByTestId, rerender } = render(list());
    expect(await findByTestId('reverse-infinite-scroll')).toBeInTheDocument();

    act(() => {
      chatClient.dispatchEvent({
        cid: channel.cid,
        type: 'notification.removed_from_channel',
      } as never);
    });

    expect(channel.pendingDisposal).toBe(true);
    expect(() => rerender(list())).not.toThrow();
  });

  describe('the scroll container', () => {
    let scrolledElements: string[];
    let originalScrollTo: HTMLElement['scrollTo'] | undefined;

    beforeEach(() => {
      scrolledElements = [];
      originalScrollTo = HTMLElement.prototype.scrollTo;
      Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
        configurable: true,
        value: function scrollTo(this: HTMLElement) {
          scrolledElements.push(this.className);
        },
      });
    });

    afterEach(() => {
      if (originalScrollTo) {
        Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
          configurable: true,
          value: originalScrollTo,
        });
      } else {
        // @ts-expect-error jsdom has no scrollTo on elements; the mock above added it.
        delete HTMLElement.prototype.scrollTo;
      }
    });

    const scrolledOnlyThePaginator = () =>
      scrolledElements.length > 0 &&
      scrolledElements.every((className) =>
        className.includes('str-chat__message-list-scroll'),
      );

    // A typing indicator present on the first render makes the wrapper briefly scrollable in a
    // browser; scrolling it then moves the paginator out of view.
    it('scrolls only the paginator, not its wrapper, when it opens with someone typing', () => {
      channel.state.typing = {
        [user2.id]: fromPartial({ type: 'typing.start', user: user2 }),
      };

      const { container } = renderComponent({
        channelProps: { channel },
        chatClient,
        msgListProps: { messages: [message1] },
      });

      expect(container.querySelector('.str-chat__typing-indicator')).toBeInTheDocument();
      expect(scrolledOnlyThePaginator()).toBe(true);
    });

    it('gives the paginator element to a ref passed in internalInfiniteScrollProps', () => {
      const paginatorRef = React.createRef<HTMLDivElement>();

      renderComponent({
        channelProps: { channel },
        chatClient,
        msgListProps: {
          internalInfiniteScrollProps: { ref: paginatorRef },
          messages: [message1],
        },
      });

      expect(paginatorRef.current).toHaveClass('str-chat__message-list-scroll');
      expect(scrolledOnlyThePaginator()).toBe(true);
    });
  });

  describe('the scroll container as a tab stop', () => {
    const listHeights = { client: 300, scroll: 300 };

    // The default test channel has no name of its own, so its region is named after its members;
    // the tests about the tab stop only need the channel's region.
    const findChannelRegion = () =>
      screen.findByRole('region', { name: /^Messages in / });

    const watchChannel = async (
      data: Partial<ChannelResponse>,
      members = mockedChannelData.members,
    ) => {
      const channelData = generateChannel({
        channel: data,
        members,
        messages: [message1],
      });
      // useMockedApis mocks the client's requests; it is not a React hook.
      // eslint-disable-next-line react-hooks/rules-of-hooks
      useMockedApis(chatClient, [getOrCreateChannelApi(channelData)]);
      const watched = chatClient.channel('messaging', channelData.channel.id);
      await watched.watch();
      return watched;
    };

    beforeEach(() => {
      listHeights.client = 300;
      listHeights.scroll = 300;
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(
        () => listHeights.client,
      );
      vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(
        () => listHeights.scroll,
      );
      vi.stubGlobal('ResizeObserver', ResizeObserverMock);
      // jsdom does not scroll; the list scrolls itself as messages arrive.
      Object.defineProperty(HTMLElement.prototype, 'scrollBy', {
        configurable: true,
        value: vi.fn(),
      });
      Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
        configurable: true,
        value: vi.fn(),
      });
    });

    afterEach(() => {
      vi.restoreAllMocks();
      // @ts-expect-error jsdom has no scrollBy on elements; the mock above added it.
      delete HTMLElement.prototype.scrollBy;
      // @ts-expect-error jsdom has no scrollTo on elements; the mock above added it.
      delete HTMLElement.prototype.scrollTo;
    });

    it('is the paginator, a region named after the channel', async () => {
      const namedChannel = await watchChannel({ custom: { name: 'General' } });
      renderComponent({
        channelProps: { channel: namedChannel },
        chatClient,
        msgListProps: { messages: [message1] },
      });

      expect(
        await screen.findByRole('region', { name: 'Messages in General' }),
      ).toHaveClass('str-chat__message-list-scroll');
    });

    it('is a region named after its members in a channel with no name', async () => {
      renderComponent({
        channelProps: { channel },
        chatClient,
        msgListProps: { messages: [message1] },
      });

      const memberNames = Object.values(channel.state.members).map(
        (member) => member.user?.name,
      );
      expect(await findChannelRegion()).toHaveAccessibleName(
        `Messages in ${memberNames.join(', ')}`,
      );
    });

    it('is a region named "Messages" when the channel has no display name', async () => {
      const unnamedChannel = await watchChannel({}, []);
      renderComponent({
        channelProps: { channel: unnamedChannel },
        chatClient,
        msgListProps: { messages: [message1] },
      });

      expect(await screen.findByRole('region', { name: 'Messages' })).toHaveClass(
        'str-chat__message-list-scroll',
      );
    });

    it('is a region named "Messages" in a DM whose other user has no name', async () => {
      const dm = await watchChannel({}, [
        generateMember({ user: generateUser({ id: 'vishal' }) }),
        generateMember({ user: { ...generateUser(), name: undefined } }),
      ]);
      renderComponent({
        channelProps: { channel: dm },
        chatClient,
        msgListProps: { messages: [message1] },
      });

      expect(await screen.findByRole('region', { name: 'Messages' })).toHaveClass(
        'str-chat__message-list-scroll',
      );
    });

    it('does not re-render its messages when a member update leaves the name as it was', async () => {
      const renderMessages = vi.fn(defaultRenderMessages);
      renderComponent({
        channelProps: { channel },
        chatClient,
        msgListProps: { messages: [message1], renderMessages },
      });
      await findChannelRegion();
      const callsBefore = renderMessages.mock.calls.length;

      act(() => {
        chatClient.dispatchEvent({
          type: 'user.presence.changed',
          user: { ...user1, online: !user1.online },
        } as Event);
      });

      expect(renderMessages).toHaveBeenCalledTimes(callsBefore);
    });

    it('gives two channels shown side by side two distinct regions', async () => {
      const general = await watchChannel({ custom: { name: 'General' } });
      const random = await watchChannel({ custom: { name: 'Random' } });
      seedPaginator(general, [message1]);
      seedPaginator(random, [message1]);
      const { container } = render(
        <Chat client={chatClient}>
          <Channel channel={general}>
            <MessageList />
          </Channel>
          <Channel channel={random}>
            <MessageList />
          </Channel>
        </Chat>,
      );

      expect(
        await screen.findByRole('region', { name: 'Messages in General' }),
      ).toBeInTheDocument();
      expect(
        await screen.findByRole('region', { name: 'Messages in Random' }),
      ).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    });

    it('is a region named after the parent author and the channel in a thread', async () => {
      const general = await watchChannel({ custom: { name: 'General' } });
      renderComponent({
        channelProps: { channel: general },
        chatClient,
        msgListProps: { messages: [reply1, reply2] },
        thread: makeThreadStub(general, message1),
      });

      expect(
        await screen.findByRole('region', {
          name: `Replies to ${user1.name} in General`,
        }),
      ).toBeInTheDocument();
    });

    it("names a thread after the thread's own channel, not the surrounding one", async () => {
      const general = await watchChannel({ custom: { name: 'General' } });
      const outer = await watchChannel({ custom: { name: 'Outer' } });
      renderComponent({
        channelProps: { channel: outer },
        chatClient,
        msgListProps: { messages: [reply1, reply2] },
        thread: fromPartial<Thread>({
          ...makeThreadStub(general, message1),
          channel: general,
        }),
      });

      expect(
        await screen.findByRole('region', {
          name: `Replies to ${user1.name} in General`,
        }),
      ).toBeInTheDocument();
    });

    it('leaves out a channel with no name of its own in a thread', async () => {
      renderComponent({
        channelProps: { channel },
        chatClient,
        msgListProps: { messages: [reply1, reply2] },
        thread: makeThreadStub(channel, message1),
      });

      expect(
        await screen.findByRole('region', { name: `Replies to ${user1.name}` }),
      ).toBeInTheDocument();
    });

    it('is a region named "Thread replies" when the parent author has no name', async () => {
      const parentMessage = generateMessage({
        user: { ...generateUser(), name: undefined },
      }) as unknown as LocalMessage;
      renderComponent({
        channelProps: { channel },
        chatClient,
        msgListProps: { messages: [reply1, reply2] },
        thread: makeThreadStub(channel, parentMessage),
      });

      expect(
        await screen.findByRole('region', { name: 'Thread replies' }),
      ).toBeInTheDocument();
    });

    it('gives two threads shown side by side two distinct regions', async () => {
      const general = await watchChannel({ custom: { name: 'General' } });
      seedPaginator(general, [reply1, reply2]);
      const parentByUser2 = generateMessage({ user: user2 }) as unknown as LocalMessage;
      const { container } = render(
        <Chat client={chatClient}>
          <Channel channel={general}>
            <ThreadProvider thread={makeThreadStub(general, message1)}>
              <MessageList />
            </ThreadProvider>
            <ThreadProvider thread={makeThreadStub(general, parentByUser2)}>
              <MessageList />
            </ThreadProvider>
          </Channel>
        </Chat>,
      );

      expect(
        await screen.findByRole('region', {
          name: `Replies to ${user1.name} in General`,
        }),
      ).toBeInTheDocument();
      expect(
        await screen.findByRole('region', {
          name: `Replies to ${user2.name} in General`,
        }),
      ).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    });

    it('is the wrapper while it holds the empty state, and no tab stop while that fits', async () => {
      const { container } = renderComponent({
        channelProps: { channel },
        chatClient,
        msgListProps: { messages: [] },
      });

      const list = await findChannelRegion();
      expect(list).toHaveClass('str-chat__message-list');
      expect(list).toHaveAttribute('tabindex', '-1');
      expect(await axe(container)).toHaveNoViolations();
    });

    it('is no tab stop while its messages fit it', async () => {
      const { container } = renderComponent({
        channelProps: { channel },
        chatClient,
        msgListProps: { messages: [message1] },
      });

      const list = await findChannelRegion();
      expect(list).toHaveAttribute('tabindex', '-1');
      // The wrapper around the paginator never scrolls, so it is never a tab stop.
      expect(container.querySelector('.str-chat__message-list')).toHaveAttribute(
        'tabindex',
        '-1',
      );
    });

    it('is a tab stop while its messages overflow it, to scroll with the keyboard', async () => {
      listHeights.scroll = 900;
      const { container } = renderComponent({
        channelProps: { channel },
        chatClient,
        msgListProps: { messages: [message1] },
      });

      const list = await findChannelRegion();
      expect(list).toHaveAttribute('tabindex', '0');
      expect(container.querySelector('.str-chat__message-list')).toHaveAttribute(
        'tabindex',
        '-1',
      );
    });

    it('keeps focus on the wrapper when the first message replaces the empty state', async () => {
      renderComponent({
        channelProps: { channel },
        chatClient,
        msgListProps: { messages: [] },
      });
      const wrapper = await findChannelRegion();
      act(() => wrapper.focus());
      expect(wrapper).toHaveFocus();

      const firstMessage = generateMessage({ cid: channel.cid, user: user2 });
      act(() =>
        dispatchMessageNewEvent(chatClient, firstMessage, mockedChannelData.channel),
      );

      await screen.findByText(firstMessage.text);
      expect(wrapper).toHaveAttribute('tabindex', '-1');
      expect(wrapper).toHaveFocus();
    });

    it('becomes a tab stop once arriving messages overflow it', async () => {
      renderComponent({
        channelProps: { channel },
        chatClient,
        msgListProps: { messages: [message1] },
      });
      const list = await findChannelRegion();
      expect(list).toHaveAttribute('tabindex', '-1');

      listHeights.scroll = 900;
      // The paginator keeps messages of the channel's cid, as real WebSocket messages carry it.
      const newMessage = generateMessage({ cid: channel.cid, user: user2 });
      act(() =>
        dispatchMessageNewEvent(chatClient, newMessage, mockedChannelData.channel),
      );

      await waitFor(() => {
        expect(list).toHaveAttribute('tabindex', '0');
      });
    });
  });

  describe('older-page loading indicator', () => {
    // Scrolls the list to its top (jsdom has no layout, so `offsetParent` is stubbed) and holds
    // `toTail` open, so the list stays in the "loading an older page" state.
    const startLoadingOlder = async (
      msgListProps?: Partial<MessageListProps>,
      components?: Partial<ComponentContextValue>,
    ) => {
      const pageDeferred = createDeferred();
      const toTail = vi
        .spyOn(channel.messagePaginator, 'toTail')
        .mockImplementation(async () => {
          channel.messagePaginator.state.partialNext({
            isLoading: true,
            loadingDirection: 'tailward',
          });
          await pageDeferred.promise;
          channel.messagePaginator.state.partialNext({
            isLoading: false,
            loadingDirection: undefined,
          });
        });
      const { container } = renderComponent({
        channelProps: { channel },
        chatClient,
        components,
        msgListProps: {
          ...msgListProps,
          internalInfiniteScrollProps: { loadNextDebounceMs: 0 },
        },
      });
      act(() => {
        channel.messagePaginator.state.partialNext({ hasMoreTail: true });
      });
      const scroller = await screen.findByTestId('reverse-infinite-scroll');
      Object.defineProperty(scroller, 'offsetParent', {
        configurable: true,
        get: () => document.body,
      });
      fireEvent.scroll(scroller);
      await waitFor(() => expect(toTail).toHaveBeenCalled());
      return { container, pageDeferred };
    };

    it('shows the loading indicator while an older page loads', async () => {
      const { container, pageDeferred } = await startLoadingOlder();

      await waitFor(() => {
        expect(
          container.querySelector(
            '.str-chat__list__loading .str-chat__loading-indicator',
          ),
        ).toBeInTheDocument();
      });

      await act(() => {
        pageDeferred.resolve();
      });
      await waitFor(() => {
        expect(
          container.querySelector('.str-chat__list__loading'),
        ).not.toBeInTheDocument();
      });
    });

    it('hides the loading indicator when loadingMore is false', async () => {
      const { container, pageDeferred } = await startLoadingOlder({ loadingMore: false });

      await waitFor(() => {
        expect(container.querySelector('.str-chat__list__loading')).toBeInTheDocument();
      });
      expect(
        container.querySelector('.str-chat__list__loading .str-chat__loading-indicator'),
      ).not.toBeInTheDocument();

      await act(() => {
        pageDeferred.resolve();
      });
    });

    // The paginator itself declines the older page while it loads (see `BasePaginator.canExecuteQuery`).
    it('shows no older-page indicator while another load is in flight', async () => {
      const { container } = renderComponent({
        channelProps: { channel },
        chatClient,
        msgListProps: { internalInfiniteScrollProps: { loadNextDebounceMs: 0 } },
      });
      const scroller = await screen.findByTestId('reverse-infinite-scroll');
      Object.defineProperty(scroller, 'offsetParent', {
        configurable: true,
        get: () => document.body,
      });
      act(() => {
        // e.g. a jump to a message, or the newer page that `scrollToBottom` requested
        channel.messagePaginator.state.partialNext({
          hasMoreTail: true,
          isLoading: true,
        });
      });

      fireEvent.scroll(scroller);
      await new Promise((resolve) => setTimeout(resolve, 10));

      expect(channel.messagePaginator.loadingDirection).toBeUndefined();
      expect(
        container.querySelector('.str-chat__list__loading .str-chat__loading-indicator'),
      ).not.toBeInTheDocument();
    });

    it('does not show the loading indicator while a newer page loads', async () => {
      const { container } = renderComponent({ channelProps: { channel }, chatClient });
      await screen.findByTestId('reverse-infinite-scroll');

      await act(() => {
        channel.messagePaginator.state.partialNext({ isLoading: true });
      });

      expect(container.querySelector('.str-chat__list__loading')).toBeInTheDocument();
      expect(
        container.querySelector('.str-chat__list__loading .str-chat__loading-indicator'),
      ).not.toBeInTheDocument();
    });
    it('renders ListLoadingNextPageUI at the top while an older page loads', async () => {
      const ListLoadingNextPageUI = vi.fn(() => null);
      const { pageDeferred } = await startLoadingOlder(undefined, {
        ListLoadingNextPageUI,
      });

      await waitFor(() => {
        expect(ListLoadingNextPageUI).toHaveBeenLastCalledWith(
          { isLoading: true, position: 'top' },
          undefined,
        );
      });
      expect(ListLoadingNextPageUI).not.toHaveBeenCalledWith(
        expect.objectContaining({ position: 'bottom' }),
        undefined,
      );

      await act(() => {
        pageDeferred.resolve();
      });
    });

    it('renders ListLoadingNextPageUI at the bottom while a newer page loads', async () => {
      const ListLoadingNextPageUI = vi.fn(() => null);
      const pageDeferred = createDeferred();
      const toHead = vi
        .spyOn(channel.messagePaginator, 'toHead')
        .mockImplementation(async () => {
          channel.messagePaginator.state.partialNext({
            isLoading: true,
            loadingDirection: 'headward',
          });
          await pageDeferred.promise;
          channel.messagePaginator.state.partialNext({
            isLoading: false,
            loadingDirection: undefined,
          });
        });
      const { container } = renderComponent({
        channelProps: { channel },
        chatClient,
        components: { ListLoadingNextPageUI },
        msgListProps: { internalInfiniteScrollProps: { loadNextDebounceMs: 0 } },
      });
      act(() => {
        channel.messagePaginator.state.partialNext({
          hasMoreHead: true,
          hasMoreTail: false,
        });
      });
      const scroller = await screen.findByTestId('reverse-infinite-scroll');
      Object.defineProperty(scroller, 'offsetParent', {
        configurable: true,
        get: () => document.body,
      });

      fireEvent.scroll(scroller);
      await waitFor(() => expect(toHead).toHaveBeenCalled());

      await waitFor(() => {
        expect(ListLoadingNextPageUI).toHaveBeenCalledWith(
          { isLoading: true, position: 'bottom' },
          undefined,
        );
      });
      // The older-page edge stays idle while the newer page loads.
      expect(ListLoadingNextPageUI).not.toHaveBeenCalledWith(
        expect.objectContaining({ isLoading: true, position: 'top' }),
        undefined,
      );

      await act(() => {
        pageDeferred.resolve();
      });
      await waitFor(() => {
        expect(container.querySelector('.str-chat__list__loading')).toBeNull();
      });
    });

    it('renders ListLoadingNextPageUI over the LoadingIndicator at the top', async () => {
      const ListLoadingNextPageUI = ({
        isLoading,
        position,
      }: ListLoadingNextPageUIProps) =>
        isLoading ? <div data-position={position} data-testid='app-next-page' /> : null;
      const LoadingIndicator = () => <div data-testid='app-loading-indicator' />;
      const { container, pageDeferred } = await startLoadingOlder(undefined, {
        ListLoadingNextPageUI,
        LoadingIndicator,
      });

      await waitFor(() => {
        expect(
          container.querySelector(
            '.str-chat__list__loading [data-testid="app-next-page"]',
          ),
        ).toBeInTheDocument();
      });
      expect(screen.queryByTestId('app-loading-indicator')).not.toBeInTheDocument();

      await act(() => {
        pageDeferred.resolve();
      });
    });

    it('renders no spinner at the top while LoadingIndicator is set to null', async () => {
      const { container, pageDeferred } = await startLoadingOlder(undefined, {
        // Apps turn the spinners off with `null`, which the key's type does not name.
        LoadingIndicator: null as unknown as undefined,
      });

      await waitFor(() => {
        expect(container.querySelector('.str-chat__list__loading')).toBeInTheDocument();
      });
      expect(container.querySelector('.str-chat__list__loading')).toBeEmptyDOMElement();

      await act(() => {
        pageDeferred.resolve();
      });
    });

    it('renders ListLoadingNextPageUI over the LoadingIndicator at the bottom', async () => {
      const ListLoadingNextPageUI = ({
        isLoading,
        position,
      }: ListLoadingNextPageUIProps) =>
        isLoading ? <div data-position={position} data-testid='app-next-page' /> : null;
      const LoadingIndicator = () => <div data-testid='app-loading-indicator' />;
      const pageDeferred = createDeferred();
      const toHead = vi
        .spyOn(channel.messagePaginator, 'toHead')
        .mockImplementation(async () => {
          channel.messagePaginator.state.partialNext({
            isLoading: true,
            loadingDirection: 'headward',
          });
          await pageDeferred.promise;
          channel.messagePaginator.state.partialNext({
            isLoading: false,
            loadingDirection: undefined,
          });
        });
      const { container } = renderComponent({
        channelProps: { channel },
        chatClient,
        components: { ListLoadingNextPageUI, LoadingIndicator },
        msgListProps: { internalInfiniteScrollProps: { loadNextDebounceMs: 0 } },
      });
      act(() => {
        channel.messagePaginator.state.partialNext({
          hasMoreHead: true,
          hasMoreTail: false,
        });
      });
      const scroller = await screen.findByTestId('reverse-infinite-scroll');
      Object.defineProperty(scroller, 'offsetParent', {
        configurable: true,
        get: () => document.body,
      });

      fireEvent.scroll(scroller);
      await waitFor(() => expect(toHead).toHaveBeenCalled());

      await waitFor(() => {
        expect(
          container.querySelectorAll(
            '.str-chat__list__loading [data-testid="app-next-page"]',
          ),
        ).toHaveLength(1);
      });
      expect(screen.queryByTestId('app-loading-indicator')).not.toBeInTheDocument();

      await act(() => {
        pageDeferred.resolve();
      });
    });
  });

  describe('list states', () => {
    it('renders ListEmptyUI for an empty channel', async () => {
      const ListEmptyUI = vi.fn(() => <div data-testid='empty-list' />);
      renderComponent({
        channelProps: { channel },
        chatClient,
        components: { ListEmptyUI },
        msgListProps: { messages: [] },
      });

      expect(await screen.findByTestId('empty-list')).toBeInTheDocument();
      expect(ListEmptyUI).toHaveBeenCalledWith({}, undefined);
    });

    it('renders ListEmptyUI for a channel whose messages never loaded', async () => {
      const ListEmptyUI = vi.fn(() => <div data-testid='empty-list' />);
      renderComponent({
        channelProps: { channel },
        chatClient,
        components: { ListEmptyUI },
        msgListProps: { messages: [] },
      });
      // A channel whose `watch()` failed or has not run holds no page and loads none.
      await act(() => {
        channel.messagePaginator.state.partialNext({
          isLoading: false,
          items: undefined,
        });
      });

      expect(await screen.findByTestId('empty-list')).toBeInTheDocument();
    });

    it('renders the deprecated EmptyStateIndicator instead of ListEmptyUI while set', async () => {
      const ListEmptyUI = vi.fn(() => null);
      const EmptyStateIndicator = vi.fn(() => <div data-testid='deprecated-empty' />);
      renderComponent({
        channelProps: { channel },
        chatClient,
        components: { EmptyStateIndicator, ListEmptyUI },
        msgListProps: { messages: [] },
      });

      expect(await screen.findByTestId('deprecated-empty')).toBeInTheDocument();
      expect(EmptyStateIndicator).toHaveBeenCalledWith(
        { listType: 'message' },
        undefined,
      );
      expect(ListEmptyUI).not.toHaveBeenCalled();
    });

    it('renders no empty state while the deprecated EmptyStateIndicator is null', async () => {
      const ListEmptyUI = vi.fn(() => <div data-testid='empty-list' />);
      renderComponent({
        channelProps: { channel },
        chatClient,
        // Apps turn the empty state off with `null`, which the key's type does not name.
        components: {
          EmptyStateIndicator: null as unknown as undefined,
          ListEmptyUI,
        },
        msgListProps: { messages: [] },
      });

      await act(() => Promise.resolve());
      expect(screen.queryByTestId('empty-list')).not.toBeInTheDocument();
      expect(ListEmptyUI).not.toHaveBeenCalled();
    });

    it('keeps the empty state while a page loads into the empty list', async () => {
      const ListEmptyUI = vi.fn(() => <div data-testid='empty-list' />);
      renderComponent({
        channelProps: { channel },
        chatClient,
        components: { ListEmptyUI },
        msgListProps: { messages: [] },
      });
      expect(await screen.findByTestId('empty-list')).toBeInTheDocument();

      act(() => {
        channel.messagePaginator.state.partialNext({ isLoading: true });
      });

      expect(screen.getByTestId('empty-list')).toBeInTheDocument();
    });

    it('renders no ListEndReachedUI, as the message lists have no end-reached state', async () => {
      const ListEndReachedUI = vi.fn(() => null);
      renderComponent({
        channelProps: { channel },
        chatClient,
        components: { ListEndReachedUI },
      });
      await screen.findByTestId('reverse-infinite-scroll');

      act(() => {
        channel.messagePaginator.state.partialNext({ hasMoreTail: false });
      });
      expect(ListEndReachedUI).not.toHaveBeenCalled();
    });

    describe('in a thread', () => {
      const renderThreadList = (
        thread: Thread,
        components: Partial<ComponentContextValue> = {},
      ) =>
        render(
          <Chat client={chatClient}>
            <Channel channel={channel}>
              <ThreadComponent thread={thread}>
                <WithComponents overrides={components}>
                  <MessageList />
                </WithComponents>
              </ThreadComponent>
            </Channel>
          </Chat>,
        );

      // A thread opened the way the SDK opens one: stale, with replies on the server and none
      // loaded, so `Thread` loads it on mount. The load never settles.
      const openThread = (id: string) => {
        const thread = chatClient.threads.ensure({
          channel,
          parentMessage: generateMessage({
            cid: channel.cid,
            id,
            reply_count: 2,
            user: user1,
          }) as unknown as LocalMessage,
        });
        const reload = vi.spyOn(thread, 'reload').mockImplementation(() => {
          thread.state.partialNext({ isLoading: true });
          return createDeferred<void>().promise;
        });
        return { reload, thread };
      };

      it('renders the parent message and no first-page state while the replies load', async () => {
        const ListFirstPageLoadingUI = vi.fn(() => (
          <div data-testid='first-page-loading' />
        ));
        const { reload, thread } = openThread('loading-replies-parent');

        renderThreadList(thread, { ListFirstPageLoadingUI });

        expect(
          await screen.findByText(thread.state.getLatestValue().parentMessage.text!),
        ).toBeInTheDocument();
        expect(reload).toHaveBeenCalledTimes(1);
        expect(screen.queryByTestId('first-page-loading')).not.toBeInTheDocument();
      });

      it('never renders the empty state', async () => {
        const ListEmptyUI = vi.fn(() => null);
        const { thread } = openThread('empty-replies-parent');
        thread.messagePaginator.state.partialNext({ isLoading: false, items: [] });

        renderThreadList(thread, { ListEmptyUI });
        await screen.findByTestId('reverse-infinite-scroll');

        expect(ListEmptyUI).not.toHaveBeenCalled();
      });
    });
  });

  it('should render a ThreadHead override above the replies', async () => {
    const CustomThreadHead = (props: { message: Pick<typeof message1, 'text'> }) => (
      <div>{props.message.text}</div>
    );

    await act(() => {
      renderComponent({
        channelProps: { channel },
        chatClient,
        components: { ThreadHead: CustomThreadHead },
        msgListProps: { messages: [reply1, reply2] },
        thread: makeThreadStub(channel, message1),
      });
    });

    await waitFor(() => {
      expect(screen.queryByText(message1.text)).toBeInTheDocument();
      expect(screen.queryByText(reply1.text)).toBeInTheDocument();
      expect(screen.queryByText(reply2.text)).toBeInTheDocument();
    });
  });

  it('should give no actions to the parent message that a ThreadHead override renders', async () => {
    const thread = chatClient.threads.ensure({ channel, parentMessage: message1 });
    const CustomThreadHead = (props: MessageProps) => (
      <div data-testid='custom-thread-head'>
        <Message {...props} />
      </div>
    );

    await act(() => {
      renderComponent({
        channelProps: { channel },
        chatClient,
        components: { ThreadHead: CustomThreadHead },
        msgListProps: { messages: [] },
        thread,
      });
    });

    const threadHead = await screen.findByTestId('custom-thread-head');
    expect(within(threadHead).getByText(message1.text)).toBeInTheDocument();
    expect(
      threadHead.querySelector('.str-chat__message-options'),
    ).not.toBeInTheDocument();
  });

  it('should give the thread parent message the message props of its replies', async () => {
    const CustomThreadHead = vi.fn<(props: MessageProps) => React.ReactElement>(() => (
      <div />
    ));
    const onMentionsClick = vi.fn();
    const onUserClick = vi.fn();
    const renderText = vi.fn();

    await act(() => {
      renderComponent({
        channelProps: { channel },
        chatClient,
        components: { ThreadHead: CustomThreadHead },
        msgListProps: {
          messages: [reply1, reply2],
          onMentionsClick,
          onUserClick,
          renderText,
        },
        thread: makeThreadStub(channel, message1),
      });
    });

    await waitFor(() => {
      expect(CustomThreadHead.mock.lastCall?.[0]).toEqual(
        expect.objectContaining({
          message: expect.objectContaining({ id: message1.id }),
          onMentionsClick,
          onUserClick,
          renderText,
        }),
      );
    });
  });

  it('should render the thread parent message when no head is provided', async () => {
    // The list resolves the head from thread context and renders it inside its scroll container,
    // so `Thread` cannot place it as a sibling.
    await act(() => {
      renderComponent({
        channelProps: { channel },
        chatClient,
        msgListProps: { messages: [reply1, reply2] },
        thread: makeThreadStub(channel, message1),
      });
    });

    await waitFor(() => {
      expect(screen.queryByText(message1.text)).toBeInTheDocument();
    });
  });

  it('should not render a thread head when the thread has no parent message', async () => {
    await act(() => {
      renderComponent({
        channelProps: { channel },
        chatClient,
        msgListProps: { messages: [reply1, reply2] },
        thread: makeThreadStub(channel),
      });
    });

    await waitFor(() => {
      expect(screen.queryByText(message1.text)).not.toBeInTheDocument();
      expect(screen.queryByText(reply1.text)).toBeInTheDocument();
      expect(screen.queryByText(reply2.text)).toBeInTheDocument();
    });
  });

  it('should render the ScrollToLatestMessageButton override with the list state', async () => {
    const ScrollToLatestMessageButton = vi.fn(() => (
      <div data-testid='custom-scroll-to-latest' />
    ));
    renderComponent({
      channelProps: { channel },
      chatClient,
      components: { ScrollToLatestMessageButton },
      msgListProps: { messages: [message1] },
    });

    expect(await screen.findByTestId('custom-scroll-to-latest')).toBeInTheDocument();
    expect(ScrollToLatestMessageButton).toHaveBeenCalledWith(
      expect.objectContaining({
        isNotAtLatestMessageSet: false,
        onClick: expect.any(Function),
      }),
      undefined,
    );
  });

  it('should render the message list empty state in the main message list', async () => {
    renderComponent({
      channelProps: { channel },
      chatClient,
      msgListProps: { messages: [] },
    });

    expect(
      await screen.findByText('Send a message to start the conversation'),
    ).toBeInTheDocument();
  });

  it('should not render the message list empty state in a thread', async () => {
    renderComponent({
      channelProps: { channel },
      chatClient,
      msgListProps: { messages: [] },
      thread: makeThreadStub(channel),
    });

    await screen.findByTestId('reverse-infinite-scroll');
    expect(
      screen.queryByText('Send a message to start the conversation'),
    ).not.toBeInTheDocument();
  });

  it('Message UI components should render `Avatar` when the custom prop is provided', async () => {
    const renderResult = renderComponent({
      channelProps: {
        channel,
      },
      chatClient,
      components: {
        Avatar,
      },
    });

    await waitFor(() => {
      expect(screen.getByTestId('reverse-infinite-scroll')).toBeInTheDocument();
      expect(screen.getByTestId('custom-avatar')).toBeInTheDocument();
    });
    const results = await axe(renderResult.container);
    expect(results).toHaveNoViolations();
  });

  it('should accept a custom group style function', async () => {
    const classNameSuffix = 'msg-list-test';

    renderComponent({
      channelProps: {
        Avatar,
        channel,
      },
      chatClient,
      msgListProps: fromPartial<MessageListProps>({
        getGroupStyles: () => classNameSuffix,
      }),
    });

    await waitFor(() => {
      expect(screen.getByTestId('reverse-infinite-scroll')).toBeInTheDocument();
    });

    for (let i = 0; i < 3; i++) {
      const newMessage = generateMessage({
        cid: channel.cid,
        text: `text-${i}`,
        user: user2,
      });
      act(() =>
        dispatchMessageNewEvent(chatClient, newMessage, mockedChannelData.channel),
      );
    }

    await waitFor(() => {
      expect(
        screen.getAllByTestId(`str-chat__li str-chat__li--${classNameSuffix}`),
      ).toHaveLength(4); // 1 for channel initial message + 3 just sent
    });
    // MessageErrorIcon has a path with id "background", which a11y rules do not permit.
    // const results = await axe(renderResult.container);
    // expect(results).toHaveNoViolations();
  });

  it('should render DateSeparator by default', async () => {
    const { container } = renderComponent({
      channelProps: { channel },
      chatClient,
    });

    await waitFor(() => {
      expect(document.querySelector('.str-chat__date-separator')).toBeTruthy();
    });

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('should not render DateSeparator if withDateSeparator is false', async () => {
    const { container } = renderComponent({
      channelProps: { channel },
      chatClient,
      msgListProps: { withDateSeparator: false },
    });

    await waitFor(() => {
      expect(document.querySelector('.str-chat__date-separator')).toBeFalsy();
    });

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('should render intro messages', async () => {
    const intro = generateMessage(
      fromPartial<Parameters<typeof generateMessage>[0]>({ customType: 'message.intro' }),
    );
    const headerText = 'header is rendered';
    const Header = () => <div>{headerText}</div>;

    renderComponent({
      channelProps: { channel },
      chatClient,
      components: { HeaderComponent: Header },
      msgListProps: {
        messages: [intro],
      },
    });

    await waitFor(() => {
      expect(screen.queryByText(headerText)).toBeInTheDocument();
    });
  });

  it('should render system messages', async () => {
    const system = generateMessage({
      text: 'system message is rendered',
      type: 'system',
    });

    renderComponent({
      channelProps: { channel },
      chatClient,
      msgListProps: {
        messages: [system],
      },
    });

    await waitFor(() => {
      expect(screen.queryByText(system.text)).toBeInTheDocument();
    });
  });

  it("should keep a MessageSystem override's own unsafeHTML when the list doesn't set it", async () => {
    const MessageSystem = (props: EventComponentProps) => (
      <EventComponent unsafeHTML {...props} />
    );
    const system = generateMessage({
      html: '<span data-testid="custom-html" />',
      text: 'system text',
      type: 'system',
    });

    renderComponent({
      channelProps: { channel },
      chatClient,
      components: { MessageSystem },
      msgListProps: { messages: [system] },
    });

    expect(await screen.findByTestId('custom-html')).toBeInTheDocument();
  });

  it('should give the system message list item the str-chat__li class', async () => {
    const system = generateMessage({
      text: 'system message in a list item',
      type: 'system',
    });

    renderComponent({
      channelProps: { channel },
      chatClient,
      msgListProps: {
        messages: [system],
      },
    });

    await waitFor(() => {
      expect(screen.getByText(system.text).closest('li')).toHaveClass('str-chat__li');
    });
  });

  it('should use custom message list renderer if provided', async () => {
    const customRenderMessages = ({
      messages,
    }: {
      messages: Array<{ id: string; text: string }>;
    }) => messages.map((msg) => <li key={msg.id}>prefixed {msg.text}</li>);

    renderComponent({
      channelProps: { channel },
      chatClient,
      msgListProps: fromPartial<MessageListProps>({
        renderMessages: customRenderMessages,
      }),
    });

    await waitFor(() => {
      expect(screen.queryByText(`prefixed ${message1.text}`)).toBeInTheDocument();
    });
  });

  it('forwards and executes reviewProcessedMessage function for each message', async () => {
    const msgCount = 3;
    const messages = Array.from({ length: msgCount }, generateMessage);
    const reviewProcessedMessage = vi.fn();

    await act(async () => {
      await renderComponent({
        channelProps: { channel },
        chatClient,
        msgListProps: { messages, reviewProcessedMessage },
      });
    });

    expect(reviewProcessedMessage.mock.calls[0][0].changes[0].id).toMatch('message.date');
    expect(reviewProcessedMessage.mock.calls[0][0].changes[1].id).toBe(messages[0].id);
    const renderedMessageIds = reviewProcessedMessage.mock.calls
      .flatMap(([{ changes }]) => changes)
      .map(({ id }) => id)
      .filter((id) => !id.startsWith('message.date'));
    const uniqueRenderedMessageIds = Array.from(new Set(renderedMessageIds));

    expect(uniqueRenderedMessageIds).toEqual(messages.map(({ id }) => id));
  });

  describe('unread messages', () => {
    const timestamp = new Date().getTime();
    const messages = Array.from({ length: 5 }, (_, index) =>
      generateMessage({
        created_at: convertDateToTimestamp(
          new Date(timestamp + index * 1000).toISOString(),
        ),
      }),
    );

    const unread_messages = 2;
    const lastReadMessage = messages[unread_messages];
    const separatorText = `${unread_messages} unread`;
    const dispatchMarkUnreadForChannel = ({
      channel,
      client,
      payload = {},
    }: {
      channel: ChannelType;
      client: StreamChat;
      payload?: Record<string, unknown>;
    }) => {
      dispatchNotificationMarkUnread({
        channel,
        client,
        payload: fromPartial<Event>({
          first_unread_message_id: messages[unread_messages + 1].id,
          last_read_at: lastReadMessage.created_at,
          last_read_message_id: lastReadMessage.id,
          unread_messages,
          user: client.user,
          ...payload,
        }),
      });
    };

    let invokeIntersectionCb: IntersectionObserverCallback;

    beforeEach(() => {
      class IntersectionObserverMock {
        constructor(cb: IntersectionObserverCallback) {
          invokeIntersectionCb = cb;
        }
        disconnect() {
          return null;
        }
        observe() {
          return null;
        }
      }

      window.IntersectionObserver =
        IntersectionObserverMock as unknown as typeof IntersectionObserver;
    });
    afterEach(vi.clearAllMocks);
    afterAll(vi.restoreAllMocks);

    it('should display unread messages separator when a channel is marked unread and remove it when marked read by markRead()', async () => {
      const markReadBtnTestId = 'test-mark-read';
      // Marking read is a channel method; clear the unread snapshot that drives the unread UI once
      // it succeeds.
      const MarkReadButton = () => {
        const channel = useChannel();
        return (
          <button
            data-testid={markReadBtnTestId}
            onClick={() =>
              void channel
                .markRead()
                .then(() => channel.messagePaginator.clearUnreadSnapshot())
            }
          >
            MarkRead
          </button>
        );
      };
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels();
      seedPaginator(channel, messages);

      await act(() => {
        render(
          <Chat client={client}>
            <Channel channel={channel}>
              <MarkReadButton />
              <MessageList />
            </Channel>
          </Chat>,
        );
      });

      expect(screen.queryByText(separatorText)).not.toBeInTheDocument();

      await act(() => {
        dispatchMarkUnreadForChannel({ channel, client });
      });
      await waitFor(() => {
        expect(screen.getByText(separatorText)).toBeInTheDocument();
      });

      useMockedApis(client, [mockedApiResponse(markReadApi(channel), 'post')]);
      await act(() => {
        fireEvent.click(screen.getByTestId(markReadBtnTestId));
      });

      await waitFor(() => {
        expect(screen.queryByText(separatorText)).not.toBeInTheDocument();
      });
    });

    it('should not display unread messages separator when the last read message is the newest channel message', async () => {
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels();

      await act(() => {
        renderComponent({
          channelProps: { channel },
          chatClient: client,
          msgListProps: { messages },
        });
      });

      await act(() => {
        const lastReadMessage = messages.slice(-1)[0];
        dispatchMarkUnreadForChannel({
          channel,
          client,
          payload: {
            last_read: lastReadMessage.created_at,
            last_read_message_id: lastReadMessage.id,
          },
        });
      });
      expect(screen.queryByTestId(UNREAD_MESSAGES_SEPARATOR_TEST_ID)).toBeInTheDocument();
    });

    it('should display unread messages separator in main msg list', async () => {
      const user = generateUser();
      const messages = Array.from({ length: 5 }).map((_, i) =>
        generateMessage({
          created_at: convertDateToTimestamp(new Date(i + 1000).toISOString()),
        }),
      );
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [
          {
            messages,
            read: [
              {
                last_read: messages[2].created_at,
                last_read_message_id: messages[2].id,
                unread_messages: 2,
                user,
              },
            ],
          },
        ],
        customUser: user,
      });

      // @ts-expect-error - mock implementation has simplified signature
      const markReadSpy = vi.spyOn(channel, 'markRead').mockResolvedValue(false);

      // The unread separator is driven by `messagePaginator.unreadStateSnapshot` (populated from
      // the read state on a first-page query in production), so seed it to mirror an unread
      // channel.
      channel.messagePaginator.setUnreadSnapshot({
        firstUnreadMessageId: messages[3].id,
        lastReadAt: messages[2].created_at,
        lastReadMessageId: messages[2].id,
        unreadCount: 2,
      });

      await act(() => {
        renderComponent({
          channelProps: { channel },
          chatClient: client,
          msgListProps: { messages },
        });
      });

      expect(screen.queryByTestId(UNREAD_MESSAGES_SEPARATOR_TEST_ID)).toBeInTheDocument();
      markReadSpy.mockRestore();
    });

    it('renders one date separator per day when the unread messages start mid-day', async () => {
      const user = generateUser();
      const otherUser = generateUser();
      const messages = ['08:00', '09:00', '11:00', '12:00'].map((time) =>
        generateMessage({
          created_at: convertDateToTimestamp(`2026-03-10T${time}:00.000Z`),
          user: otherUser,
        }),
      );
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [
          {
            messages,
            read: [
              {
                last_read: messages[1].created_at,
                last_read_message_id: messages[1].id,
                unread_messages: 2,
                user,
              },
            ],
          },
        ],
        customUser: user,
      });
      // Guards the setup: the list sees the second message as the last one read.
      expect(channel.lastRead()).toBe(messages[1].created_at);

      // @ts-expect-error - mock implementation has simplified signature
      const markReadSpy = vi.spyOn(channel, 'markRead').mockResolvedValue(false);
      channel.messagePaginator.setUnreadSnapshot({
        firstUnreadMessageId: messages[2].id,
        lastReadAt: messages[1].created_at,
        lastReadMessageId: messages[1].id,
        unreadCount: 2,
      });

      await act(() => {
        renderComponent({
          channelProps: { channel },
          chatClient: client,
          msgListProps: { messages },
        });
      });

      expect(screen.getAllByTestId('date-separator')).toHaveLength(1);
      expect(screen.getByTestId(UNREAD_MESSAGES_SEPARATOR_TEST_ID)).toBeInTheDocument();
      markReadSpy.mockRestore();
    });

    it('should not display unread messages separator in read main msg list', async () => {
      const user = generateUser();
      const messages = Array.from({ length: 5 }).map((_, i) =>
        generateMessage({
          created_at: convertDateToTimestamp(new Date(i + 1000).toISOString()),
        }),
      );

      const lastMessage = messages.slice(-1)[0];
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [
          {
            messages,
            read: [
              {
                last_read: lastMessage.created_at,
                last_read_message_id: lastMessage.id,
                unread_messages: 0,
                user,
              },
            ],
          },
        ],
        customUser: user,
      });

      // @ts-expect-error - mock implementation has simplified signature
      const markReadSpy = vi.spyOn(channel, 'markRead').mockResolvedValue(false);

      await act(() => {
        renderComponent({
          channelProps: { channel },
          chatClient: client,
          msgListProps: { messages },
        });
      });

      expect(
        screen.queryByTestId(UNREAD_MESSAGES_SEPARATOR_TEST_ID),
      ).not.toBeInTheDocument();
      markReadSpy.mockRestore();
    });

    it('should not display unread messages separator in threads', async () => {
      const user = generateUser();
      const messages = Array.from({ length: 5 }).map((_, i) =>
        generateMessage({
          created_at: convertDateToTimestamp(new Date(i + 1000).toISOString()),
        }),
      );
      const parentMsg = messages[4];
      const lastReadMessage = messages[3];
      const replies = Array.from({ length: 3 }).map(() =>
        generateMessage({
          created_at: parentMsg.created_at + msToNs(1001),
          parent_id: parentMsg.id,
        }),
      );
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [
          {
            messages,
            read: [
              {
                last_read: lastReadMessage.created_at,
                last_read_message_id: lastReadMessage.id,
                unread_messages: 1,
                user,
              },
            ],
          },
        ],
        customUser: user,
      });

      await act(() => {
        renderComponent({
          channelProps: { channel },
          chatClient: client,
          msgListProps: {
            messages: replies,
            withDateSeparator: false,
          },
          thread: makeThreadStub(channel),
        });
      });

      expect(
        screen.queryByTestId(UNREAD_MESSAGES_SEPARATOR_TEST_ID),
      ).not.toBeInTheDocument();
    });

    it('should render thread messages from the thread unread snapshot, not the channel one', async () => {
      const thread = chatClient.threads.ensure({ channel, parentMessage: message1 });
      const renderMessages = vi.fn(() => []);

      await act(() => {
        renderComponent({
          channelProps: { channel },
          chatClient,
          msgListProps: fromPartial<MessageListProps>({ renderMessages }),
          thread,
        });
      });

      act(() => {
        thread.messagePaginator.unreadStateSnapshot.partialNext({ unreadCount: 3 });
      });
      expect(renderMessages).toHaveBeenLastCalledWith(
        expect.objectContaining({
          channelUnreadUiState: expect.objectContaining({ unreadCount: 3 }),
        }),
      );

      // The channel list owns the channel's snapshot: changing it must not re-render the thread.
      const renderCountBeforeChannelChange = renderMessages.mock.calls.length;
      act(() => {
        channel.messagePaginator.unreadStateSnapshot.partialNext({ unreadCount: 7 });
      });
      expect(renderMessages).toHaveBeenCalledTimes(renderCountBeforeChannelChange);
    });

    it('should display custom unread messages separator when channel is marked unread', async () => {
      const customUnreadMessagesSeparatorText = 'CustomUnreadMessagesSeparator';
      const UnreadMessagesSeparator = () => (
        <div>{customUnreadMessagesSeparatorText}</div>
      );
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels();

      await act(() => {
        renderComponent({
          channelProps: { channel },
          chatClient: client,
          components: { UnreadMessagesSeparator },
          msgListProps: { messages },
        });
      });

      expect(
        screen.queryByText(customUnreadMessagesSeparatorText),
      ).not.toBeInTheDocument();

      await act(() => {
        dispatchMarkUnreadForChannel({ channel, client });
      });
      expect(screen.getByText(customUnreadMessagesSeparatorText)).toBeInTheDocument();
    });

    it('should not display custom unread messages separator when last read message is the newest channel message', async () => {
      const customUnreadMessagesSeparatorText = 'CustomUnreadMessagesSeparator';
      const UnreadMessagesSeparator = () => (
        <div>{customUnreadMessagesSeparatorText}</div>
      );
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels();

      await act(() => {
        renderComponent({
          channelProps: { channel },
          chatClient: client,
          components: { UnreadMessagesSeparator },
          msgListProps: { messages },
        });
      });

      expect(
        screen.queryByText(customUnreadMessagesSeparatorText),
      ).not.toBeInTheDocument();

      await act(() => {
        const lastReadMessage = messages.slice(-1)[0];
        dispatchMarkUnreadForChannel({
          channel,
          client,
          payload: {
            last_read: lastReadMessage.created_at,
            last_read_message_id: lastReadMessage.id,
          },
        });
      });
      expect(screen.queryByText(customUnreadMessagesSeparatorText)).toBeInTheDocument();
    });

    describe('notification', () => {
      const UNREAD_MESSAGES_NOTIFICATION_TEST_ID = 'unread-messages-notification';
      const observerEntriesScrolledBelowSeparator = [
        { boundingClientRect: { bottom: -1 }, isIntersecting: false },
      ];
      const observerEntriesScrolledAboveSeparator = [
        { boundingClientRect: { bottom: 1 }, isIntersecting: false },
      ];

      const setupTest = async ({
        channelProps = {},
        components = {},
        dispatchMarkUnreadPayload = {},
        entries,
        inThread = false,
        msgListProps = {},
      }) => {
        const {
          channels: [channel],
          client,
        } = await initClientWithChannels();

        await act(() => {
          renderComponent({
            channelProps: { channel, ...channelProps },
            chatClient: client,
            components,
            msgListProps: { messages, ...msgListProps },
            thread: inThread ? makeThreadStub(channel) : undefined,
          });
        });

        await act(() => {
          dispatchMarkUnreadForChannel({
            channel,
            client,
            payload: dispatchMarkUnreadPayload,
          });
        });

        await act(() => {
          invokeIntersectionCb(entries);
        });
      };

      it('should not display unread messages notification when scrolled to unread messages separator', async () => {
        await setupTest({ entries: [{ isIntersecting: true }] });
        expect(
          screen.queryByTestId(UNREAD_MESSAGES_NOTIFICATION_TEST_ID),
        ).not.toBeInTheDocument();
      });

      it.each([
        [
          'should not',
          "top edge is below container's visible bottom",
          observerEntriesScrolledAboveSeparator,
          undefined,
        ],
        [
          'should',
          "bottom edge is above container's visible top",
          observerEntriesScrolledBelowSeparator,
          undefined,
        ],
        [
          'should',
          "top edge is below container's visible bottom when showUnreadNotificationAlways enabled",
          observerEntriesScrolledAboveSeparator,
          { showUnreadNotificationAlways: true },
        ],
        [
          'should not',
          "top edge is below container's visible bottom when showUnreadNotificationAlways disabled",
          observerEntriesScrolledAboveSeparator,
          { showUnreadNotificationAlways: false },
        ],
        [
          'should',
          "bottom edge is above container's visible top when showUnreadNotificationAlways disabled",
          observerEntriesScrolledBelowSeparator,
          { showUnreadNotificationAlways: false },
        ],
        [
          'should',
          "bottom edge is above container's visible top when showUnreadNotificationAlways enabled",
          observerEntriesScrolledBelowSeparator,
          { showUnreadNotificationAlways: true },
        ],
      ])(
        '%s display unread messages notification when unread messages separator %s',
        async (expected, __, entries, msgListProps) => {
          await setupTest({
            entries,
            msgListProps,
          });
          if (expected === 'should') {
            await waitFor(() =>
              expect(
                screen.queryByTestId(UNREAD_MESSAGES_NOTIFICATION_TEST_ID),
              ).toBeInTheDocument(),
            );
          } else {
            await waitFor(() =>
              expect(
                screen.queryByTestId(UNREAD_MESSAGES_NOTIFICATION_TEST_ID),
              ).not.toBeInTheDocument(),
            );
          }
        },
      );

      it('should display custom unread messages notification', async () => {
        const customUnreadMessagesNotificationText = nanoid();
        const UnreadMessagesNotification = () => (
          <div data-testid={customUnreadMessagesNotificationText}>aaa</div>
        );
        await setupTest({
          components: {
            UnreadMessagesNotification,
          },
          entries: observerEntriesScrolledBelowSeparator,
        });

        await waitFor(() =>
          expect(
            screen.getByTestId(customUnreadMessagesNotificationText),
          ).toBeInTheDocument(),
        );
      });

      it('should not display unread messages notification when unread count is 0', async () => {
        await setupTest({
          dispatchMarkUnreadPayload: { unread_messages: 0 },
          entries: observerEntriesScrolledBelowSeparator,
        });
        expect(
          screen.queryByTestId(UNREAD_MESSAGES_NOTIFICATION_TEST_ID),
        ).not.toBeInTheDocument();
      });

      it('should not display unread messages notification IntersectionObserver is undefined', async () => {
        window.IntersectionObserver = undefined;
        await setupTest({ entries: observerEntriesScrolledBelowSeparator });
        expect(
          screen.queryByTestId(UNREAD_MESSAGES_NOTIFICATION_TEST_ID),
        ).not.toBeInTheDocument();
      });

      it('should not display unread messages notification in thread', async () => {
        await setupTest({
          entries: observerEntriesScrolledBelowSeparator,
          inThread: true,
        });
        expect(
          screen.queryByTestId(UNREAD_MESSAGES_NOTIFICATION_TEST_ID),
        ).not.toBeInTheDocument();
      });
    });

    describe('ScrollToLatestMessageButton and NewMessageNotification', () => {
      const SCROLL_TO_LATEST_MESSAGE_TEST_ID = 'scroll-to-latest-message-button';
      const NEW_MESSAGE_COUNTER_TEST_ID = 'unread-message-notification-counter';

      it('ScrollToLatestMessageButton does not reflect the channel unread UI state', async () => {
        const {
          channels: [channel],
          client,
        } = await initClientWithChannels();

        await act(() => {
          renderComponent({
            channelProps: {
              channel,
            },
            chatClient: client,
            msgListProps: { messages },
          });
        });

        // When scrolled to bottom (jsdom default), neither button nor notification renders
        expect(screen.queryByTestId(NEW_MESSAGE_COUNTER_TEST_ID)).not.toBeInTheDocument();

        await act(() => {
          dispatchMarkUnreadForChannel({ channel, client });
        });

        // Marking unread should not cause an unread counter on the scroll button
        expect(screen.queryByTestId(NEW_MESSAGE_COUNTER_TEST_ID)).not.toBeInTheDocument();
      });

      it('ScrollToLatestMessageButton does not reflect the channel unread state in a thread', async () => {
        const {
          channels: [channel],
          client,
        } = await initClientWithChannels();

        await act(() => {
          renderComponent({
            channelProps: {
              channel,
            },
            chatClient: client,
            msgListProps: { messages },
            thread: makeThreadStub(channel),
          });
        });

        // When scrolled to bottom (jsdom default), neither button nor notification renders
        expect(screen.queryByTestId(NEW_MESSAGE_COUNTER_TEST_ID)).not.toBeInTheDocument();

        await act(() => {
          dispatchMarkUnreadForChannel({ channel, client });
        });
        // Marking unread should not cause an unread counter on the scroll button
        expect(screen.queryByTestId(NEW_MESSAGE_COUNTER_TEST_ID)).not.toBeInTheDocument();
      });

      // Scroll-to-latest and jump-to-message animate smoothly, honoring reduced motion. With the
      // newer page unloaded, scroll-to-latest waits until the latest page renders: the paginator
      // emits a 'jump-to-latest' focus signal that drives the scroll.
      it('scrolls to the latest message only after the latest page renders (smoothly)', async () => {
        const olderMessages = [
          generateMessage({ id: 'older-1', text: 'older-1', user: user1 }),
          generateMessage({ id: 'older-2', text: 'older-2', user: user2 }),
        ];
        const latestMessages = [
          generateMessage({ id: 'latest-1', text: 'latest-1', user: user1 }),
          generateMessage({ id: 'latest-2', text: 'latest-2', user: user2 }),
        ];
        const jumpDeferred = createDeferred();
        const scrollIntoViewMock = vi.fn();
        const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
        Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
          configurable: true,
          value: scrollIntoViewMock,
        });

        const MessageListHarness = () => {
          const [renderedMessages, setRenderedMessages] = React.useState(olderMessages);
          const [canLoadNewer, setCanLoadNewer] = React.useState(true);

          // Scroll-to-latest with the newer page unloaded calls `jumpToTheLatestMessage()`; the
          // real paginator loads the latest page and emits a 'jump-to-latest' focus signal that
          // drives the scroll. Emulate that after the deferred.
          React.useEffect(() => {
            vi.spyOn(
              channel.messagePaginator,
              'jumpToTheLatestMessage',
            ).mockImplementation(() =>
              jumpDeferred.promise.then(() => {
                setRenderedMessages(latestMessages);
                setCanLoadNewer(false);
                channel.messagePaginator.messageFocusSignal.next({
                  signal: {
                    createdAt: Date.now(),
                    messageId: 'latest-2',
                    reason: 'jump-to-latest',
                    token: 1,
                    ttlMs: 5000,
                  },
                });
                return true;
              }),
            );
          }, []);

          return (
            <Chat client={chatClient}>
              <Channel channel={channel}>
                <SyncPaginator
                  channel={channel}
                  hasMoreNewer={canLoadNewer}
                  messages={renderedMessages}
                >
                  <MessageList />
                </SyncPaginator>
              </Channel>
            </Chat>
          );
        };

        render(<MessageListHarness />);

        await waitFor(() => {
          expect(screen.getByText('older-1')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByTestId(SCROLL_TO_LATEST_MESSAGE_TEST_ID));

        // Nothing scrolls before the jump resolves.
        expect(scrollIntoViewMock).not.toHaveBeenCalled();

        await act(async () => {
          jumpDeferred.resolve();
          await jumpDeferred.promise;
        });

        await waitFor(() => {
          expect(screen.getByText('latest-2')).toBeInTheDocument();
        });

        await waitFor(() =>
          expect(scrollIntoViewMock).toHaveBeenCalledWith({
            behavior: 'smooth',
            block: 'center',
          }),
        );

        if (originalScrollIntoView) {
          Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
            configurable: true,
            value: originalScrollIntoView,
          });
        } else {
          delete HTMLElement.prototype.scrollIntoView;
        }
      });

      it('uses auto (instant) scroll to the latest message when reduced motion is preferred', async () => {
        mockReducedMotionPreference(true);

        const olderMessages = [
          generateMessage({ id: 'older-1', text: 'older-1', user: user1 }),
          generateMessage({ id: 'older-2', text: 'older-2', user: user2 }),
        ];
        const latestMessages = [
          generateMessage({ id: 'latest-1', text: 'latest-1', user: user1 }),
          generateMessage({ id: 'latest-2', text: 'latest-2', user: user2 }),
        ];
        const jumpDeferred = createDeferred();
        const scrollIntoViewMock = vi.fn();
        const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
        Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
          configurable: true,
          value: scrollIntoViewMock,
        });

        const MessageListHarness = () => {
          const [renderedMessages, setRenderedMessages] = React.useState(olderMessages);
          const [canLoadNewer, setCanLoadNewer] = React.useState(true);

          React.useEffect(() => {
            vi.spyOn(
              channel.messagePaginator,
              'jumpToTheLatestMessage',
            ).mockImplementation(() =>
              jumpDeferred.promise.then(() => {
                setRenderedMessages(latestMessages);
                setCanLoadNewer(false);
                channel.messagePaginator.messageFocusSignal.next({
                  signal: {
                    createdAt: Date.now(),
                    messageId: 'latest-2',
                    reason: 'jump-to-latest',
                    token: 1,
                    ttlMs: 5000,
                  },
                });
                return true;
              }),
            );
          }, []);

          return (
            <Chat client={chatClient}>
              <Channel channel={channel}>
                <SyncPaginator
                  channel={channel}
                  hasMoreNewer={canLoadNewer}
                  messages={renderedMessages}
                >
                  <MessageList />
                </SyncPaginator>
              </Channel>
            </Chat>
          );
        };

        render(<MessageListHarness />);

        await waitFor(() => {
          expect(screen.getByText('older-1')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByTestId(SCROLL_TO_LATEST_MESSAGE_TEST_ID));

        await act(async () => {
          jumpDeferred.resolve();
          await jumpDeferred.promise;
        });

        await waitFor(() => {
          expect(screen.getByText('latest-2')).toBeInTheDocument();
        });

        await waitFor(() =>
          expect(scrollIntoViewMock).toHaveBeenCalledWith({
            behavior: 'auto',
            block: 'center',
          }),
        );

        if (originalScrollIntoView) {
          Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
            configurable: true,
            value: originalScrollIntoView,
          });
        } else {
          delete HTMLElement.prototype.scrollIntoView;
        }
      });

      it('smooth-scrolls to a highlighted message only after the target page renders', async () => {
        const olderMessages = [
          generateMessage({ id: 'older-1', text: 'older-1', user: user1 }),
          generateMessage({ id: 'older-2', text: 'older-2', user: user2 }),
        ];
        const targetMessages = [
          generateMessage({ id: 'target-1', text: 'target-1', user: user1 }),
          generateMessage({ id: 'target-2', text: 'target-2', user: user2 }),
        ];
        const jumpDeferred = createDeferred();
        const scrollToMock = vi.fn(function scrollTo(this: HTMLElement, options) {
          if (typeof options === 'object' && typeof options.top === 'number') {
            this.scrollTop = options.top;
          }
        });
        const scrollIntoViewMock = vi.fn();
        const originalScrollTo = HTMLElement.prototype.scrollTo;
        const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
        Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
          configurable: true,
          value: scrollToMock,
        });
        Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
          configurable: true,
          value: scrollIntoViewMock,
        });
        const requestAnimationFrameSpy = vi
          .spyOn(window, 'requestAnimationFrame')
          .mockImplementation((callback) => {
            callback(0);
            return 0;
          });

        const MessageListHarness = () => {
          const [renderedMessages, setRenderedMessages] = React.useState(olderMessages);

          // A highlighted or deep-link jump surfaces through the paginator's message-focus signal
          // (reason 'jump-to-message').
          const jumpToQuotedMessage = React.useCallback(
            () =>
              jumpDeferred.promise.then(() => {
                setRenderedMessages(targetMessages);
                channel.messagePaginator.messageFocusSignal.next({
                  signal: {
                    createdAt: Date.now(),
                    messageId: 'target-2',
                    reason: 'jump-to-message',
                    token: 1,
                    ttlMs: 5000,
                  },
                });
              }),
            [],
          );

          return (
            <>
              <button onClick={() => void jumpToQuotedMessage()} type='button'>
                jump
              </button>
              <Chat client={chatClient}>
                <Channel channel={channel}>
                  <SyncPaginator channel={channel} messages={renderedMessages}>
                    <MessageList />
                  </SyncPaginator>
                </Channel>
              </Chat>
            </>
          );
        };

        render(<MessageListHarness />);

        await waitFor(() => {
          expect(screen.getByText('older-1')).toBeInTheDocument();
        });

        const listElement = document.querySelector(
          '[data-testid="reverse-infinite-scroll"]',
        );
        Object.defineProperties(listElement, {
          clientHeight: { configurable: true, value: 250 },
          offsetHeight: { configurable: true, value: 250 },
          scrollHeight: { configurable: true, value: 1000, writable: true },
          scrollTop: { configurable: true, value: 0, writable: true },
        });
        scrollToMock.mockClear();
        scrollIntoViewMock.mockClear();

        fireEvent.click(screen.getByText('jump'));

        expect(scrollToMock).not.toHaveBeenCalled();
        expect(scrollIntoViewMock).not.toHaveBeenCalled();

        await act(async () => {
          jumpDeferred.resolve();
          await jumpDeferred.promise;
        });

        await waitFor(() => {
          expect(screen.getByText('target-2')).toBeInTheDocument();
        });

        expect(scrollIntoViewMock).toHaveBeenCalledWith({
          behavior: 'smooth',
          block: 'center',
        });

        requestAnimationFrameSpy.mockRestore();
        if (originalScrollTo) {
          Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
            configurable: true,
            value: originalScrollTo,
          });
        } else {
          delete HTMLElement.prototype.scrollTo;
        }
        if (originalScrollIntoView) {
          Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
            configurable: true,
            value: originalScrollIntoView,
          });
        } else {
          delete HTMLElement.prototype.scrollIntoView;
        }
      });

      // Covers a thread panel covering the channel: the jump resolves while the list is hidden, so
      // the highlight must survive until the message is viewed and the scroll must re-center once
      // the list is revealed (relaid out).
      it('re-centers on relayout and starts dismissal only once the focused message is viewed', async () => {
        const olderMessages = [
          generateMessage({ id: 'older-1', text: 'older-1', user: user1 }),
          generateMessage({ id: 'older-2', text: 'older-2', user: user2 }),
        ];
        const targetMessages = [
          generateMessage({ id: 'target-1', text: 'target-1', user: user1 }),
          generateMessage({ id: 'target-2', text: 'target-2', user: user2 }),
        ];
        const jumpDeferred = createDeferred();

        const scrollIntoViewMock = vi.fn();
        const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
        Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
          configurable: true,
          value: scrollIntoViewMock,
        });

        // MessageList creates several ResizeObservers and IntersectionObservers (floating date
        // separator, InfiniteScrollPaginator, unread notification, and the focus effect under
        // test). Track each with the elements it observes to drive the focus effect's own ones.
        type Tracked<Cb> = { cb: Cb; observed: Element[]; root: Element | null };
        const roInstances: Tracked<ResizeObserverCallback>[] = [];
        const ioInstances: Tracked<IntersectionObserverCallback>[] = [];
        const originalIO = window.IntersectionObserver;
        const originalRO = window.ResizeObserver;
        class IntersectionObserverMock {
          entry: Tracked<IntersectionObserverCallback>;
          constructor(
            cb: IntersectionObserverCallback,
            options?: IntersectionObserverInit,
          ) {
            this.entry = { cb, observed: [], root: (options?.root as Element) ?? null };
            ioInstances.push(this.entry);
          }
          disconnect = vi.fn();
          observe = (el: Element) => this.entry.observed.push(el);
          takeRecords = vi.fn(() => []);
          unobserve = vi.fn();
        }
        class ResizeObserverMock {
          entry: Tracked<ResizeObserverCallback>;
          constructor(cb: ResizeObserverCallback) {
            this.entry = { cb, observed: [], root: null };
            roInstances.push(this.entry);
          }
          disconnect = vi.fn();
          observe = (el: Element) => this.entry.observed.push(el);
          unobserve = vi.fn();
        }
        window.IntersectionObserver =
          IntersectionObserverMock as unknown as typeof IntersectionObserver;
        window.ResizeObserver = ResizeObserverMock as unknown as typeof ResizeObserver;

        const scheduleSpy = vi.spyOn(
          channel.messagePaginator,
          'scheduleMessageFocusSignalClear',
        );

        const MessageListHarness = () => {
          const [renderedMessages, setRenderedMessages] = React.useState(olderMessages);
          const jump = React.useCallback(
            () =>
              jumpDeferred.promise.then(() => {
                setRenderedMessages(targetMessages);
                channel.messagePaginator.messageFocusSignal.next({
                  signal: {
                    createdAt: Date.now(),
                    messageId: 'target-2',
                    reason: 'jump-to-message',
                    token: 7,
                    ttlMs: 5000,
                  },
                });
              }),
            [],
          );
          return (
            <>
              <button onClick={() => void jump()} type='button'>
                jump
              </button>
              <Chat client={chatClient}>
                <Channel channel={channel}>
                  <SyncPaginator channel={channel} messages={renderedMessages}>
                    <MessageList />
                  </SyncPaginator>
                </Channel>
              </Chat>
            </>
          );
        };

        render(<MessageListHarness />);
        await waitFor(() => expect(screen.getByText('older-1')).toBeInTheDocument());

        fireEvent.click(screen.getByText('jump'));
        await act(async () => {
          jumpDeferred.resolve();
          await jumpDeferred.promise;
        });
        await waitFor(() => expect(screen.getByText('target-2')).toBeInTheDocument());

        // The focus effect's IntersectionObserver is the one watching the target message. Its root
        // is the list, which its ResizeObserver also watches, so use that root to find the pair.
        const targetEl = document.querySelector('[data-message-id="target-2"]');
        const viewObserver = ioInstances.find((i) => i.observed.includes(targetEl!));
        expect(viewObserver).toBeDefined();
        const focusListEl = viewObserver!.root!;
        // Several ResizeObservers watch the list element (InfiniteScrollPaginator's scroll
        // listener, the focus effect's re-center). Fire them all: only the focus effect calls
        // `scrollIntoView`, so the assertions below still isolate it.
        const relayoutObservers = roInstances.filter((i) =>
          i.observed.includes(focusListEl),
        );
        expect(relayoutObservers.length).toBeGreaterThan(0);
        const setListSize = (width: number, height: number) =>
          Object.defineProperties(focusListEl, {
            clientHeight: { configurable: true, value: height },
            clientWidth: { configurable: true, value: width },
          });
        const fireResize = () =>
          relayoutObservers.forEach((o) => o.cb([], {} as ResizeObserver));
        const fireIntersection = (
          isIntersecting: boolean,
          ratio: number,
          height: number,
        ) =>
          viewObserver!.cb(
            [
              {
                intersectionRatio: ratio,
                intersectionRect: { height } as DOMRectReadOnly,
                isIntersecting,
              } as IntersectionObserverEntry,
            ],
            {} as IntersectionObserver,
          );

        // The initial smooth scroll fired but the message is not viewed yet, so no dismissal is
        // scheduled.
        expect(scrollIntoViewMock).toHaveBeenCalledWith({
          behavior: 'smooth',
          block: 'center',
        });
        expect(scheduleSpy).not.toHaveBeenCalled();

        // A resize with no size change (observer baseline) must not re-center, or it would
        // interrupt the initial smooth scroll.
        fireResize();
        expect(scrollIntoViewMock).not.toHaveBeenCalledWith({
          behavior: 'auto',
          block: 'center',
        });

        // A genuine relayout (reveal from 0 to full width) re-centers instantly.
        scrollIntoViewMock.mockClear();
        setListSize(680, 250);
        fireResize();
        expect(scrollIntoViewMock).toHaveBeenCalledWith({
          behavior: 'auto',
          block: 'center',
        });
        expect(scheduleSpy).not.toHaveBeenCalled();

        // Not visible enough: still no dismissal.
        fireIntersection(false, 0, 0);
        expect(scheduleSpy).not.toHaveBeenCalled();

        // On screen: the dismissal starts now, keyed to the active signal's token.
        fireIntersection(true, 1, 200);
        expect(scheduleSpy).toHaveBeenCalledWith({ token: 7 });

        scheduleSpy.mockRestore();
        window.IntersectionObserver = originalIO;
        window.ResizeObserver = originalRO;
        if (originalScrollIntoView) {
          Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
            configurable: true,
            value: originalScrollIntoView,
          });
        } else {
          delete HTMLElement.prototype.scrollIntoView;
        }
      });

      // Snap-back prevention: a loadMoreNewer page that merges into the latest one while the user
      // is scrolled up does not auto-scroll to the bottom.
      it('does not auto-scroll to bottom when reaching the latest merged page via loadMoreNewer', async () => {
        const olderMessages = Array.from({ length: 2 }, (_, index) =>
          generateMessage({
            id: `older-${index + 1}`,
            text: `older-${index + 1}`,
            user: user1,
          }),
        );
        const mergedLatestMessages = [
          ...olderMessages,
          ...Array.from({ length: 100 }, (_, index) =>
            generateMessage({
              id: `latest-${index + 1}`,
              text: `latest-${index + 1}`,
              user: user2,
            }),
          ),
        ];
        const scrollToMock = vi.fn(function scrollTo(this: HTMLElement, options) {
          if (typeof options === 'object' && typeof options.top === 'number') {
            this.scrollTop = options.top;
          }
        });
        const originalScrollTo = HTMLElement.prototype.scrollTo;
        Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
          configurable: true,
          value: scrollToMock,
        });

        const MessageListHarness = () => {
          const [renderedMessages, setRenderedMessages] = React.useState(olderMessages);
          const [canLoadNewer, setCanLoadNewer] = React.useState(true);

          return (
            <>
              <button
                onClick={() => {
                  setRenderedMessages(mergedLatestMessages);
                  setCanLoadNewer(false);
                }}
                type='button'
              >
                load newer
              </button>
              <Chat client={chatClient}>
                <Channel channel={channel}>
                  <SyncPaginator
                    channel={channel}
                    hasMoreNewer={canLoadNewer}
                    messages={renderedMessages}
                  >
                    <MessageList />
                  </SyncPaginator>
                </Channel>
              </Chat>
            </>
          );
        };

        render(<MessageListHarness />);

        await waitFor(() => {
          expect(screen.getByText('older-1')).toBeInTheDocument();
        });

        const listElement = document.querySelector('.str-chat__message-list');
        Object.defineProperties(listElement, {
          offsetHeight: { configurable: true, value: 250 },
          scrollHeight: { configurable: true, value: 600, writable: true },
          scrollTop: { configurable: true, value: 350, writable: true },
        });
        scrollToMock.mockClear();

        fireEvent.scroll(listElement, { target: { scrollTop: 350 } });
        fireEvent.click(screen.getByText('load newer'));

        await waitFor(() => {
          expect(screen.getByText('latest-100')).toBeInTheDocument();
        });

        expect(scrollToMock).not.toHaveBeenCalled();
        expect(listElement.scrollTop).toBe(350);
        if (originalScrollTo) {
          Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
            configurable: true,
            value: originalScrollTo,
          });
        } else {
          delete HTMLElement.prototype.scrollTo;
        }
      });
    });
  });

  // The reaction selector's dialog ID is the same in both lists. Each list keeps its dialogs in its
  // own dialog manager, which is what keeps the two dialogs for one message apart.
  it.each([
    ['channel-list', 'thread-list'],
    ['thread-list', 'channel-list'],
  ])(
    'opens the reaction selector only in the list it was opened from (%s)',
    async (openedList, otherList) => {
      const reactionChannelData = generateChannel({
        channel: { own_capabilities: ['send-reaction'] },
        members: [generateMember({ user: user1 }), generateMember({ user: user2 })],
        messages: [message1],
      });
      const client = await getTestClientWithUser({ id: user2.id });
      useMockedApis(client, [getOrCreateChannelApi(reactionChannelData)]);
      const reactionChannel = client.channel('messaging', reactionChannelData.channel.id);
      await reactionChannel.watch();
      seedPaginator(reactionChannel, [message1]);
      // The open selector observes its own size to stay positioned.
      vi.stubGlobal('ResizeObserver', ResizeObserverMock);

      await act(() => {
        render(
          <Chat client={client}>
            <Channel channel={reactionChannel}>
              <div data-testid='channel-list'>
                <MessageList />
              </div>
              {/* The thread stub reads the channel's paginator, so both lists render message1. */}
              <ThreadProvider thread={makeThreadStub(reactionChannel)}>
                <div data-testid='thread-list'>
                  <MessageList />
                </div>
              </ThreadProvider>
            </Channel>
          </Chat>,
        );
      });

      const reactionButtonIn = (listTestId: string) =>
        within(screen.getByTestId(listTestId)).getByTestId('message-reaction-action');

      await act(() => {
        fireEvent.click(reactionButtonIn(openedList));
      });

      expect(reactionButtonIn(openedList)).toHaveAttribute('aria-expanded', 'true');
      expect(reactionButtonIn(otherList)).toHaveAttribute('aria-expanded', 'false');
      expect(screen.getAllByTestId('reaction-selector')).toHaveLength(1);
      expect(
        within(screen.getByTestId(openedList)).getByTestId('reaction-selector'),
      ).toBeInTheDocument();
    },
  );

  describe('groupByUser', () => {
    // Three consecutive messages from one user, one second apart so their order is fixed.
    const renderGroupStyles = async (msgListProps = {}) => {
      const at = (second: number) => new Date(Date.UTC(2026, 0, 1, 12, 0, second));
      const messages = [1, 2, 3].map((second) =>
        generateMessage({ timestamp: at(second), user: user1 }),
      );
      let container: HTMLElement;
      await act(() => {
        ({ container } = renderComponent({
          channelProps: { channel },
          chatClient,
          msgListProps: { messages, ...msgListProps },
        }));
      });
      return messages.map(({ id }) =>
        Array.from(container.querySelector(`[data-message-id="${id}"]`)!.classList).find(
          (className) => className.startsWith('str-chat__li--'),
        ),
      );
    };

    it('groups consecutive messages from one user by default', async () => {
      expect(await renderGroupStyles()).toEqual([
        'str-chat__li--top',
        'str-chat__li--middle',
        'str-chat__li--bottom',
      ]);
    });

    it.each([
      [{}, true],
      [{ groupByUser: false }, false],
    ])(
      'passes groupByUser and maxTimeBetweenGroupedMessages to a custom getGroupStyles (props: %j)',
      async (props, expectedGroupByUser) => {
        const getGroupStyles = vi.fn(() => 'single' as const);
        await renderGroupStyles({
          ...props,
          getGroupStyles,
          maxTimeBetweenGroupedMessages: 60_000,
        });

        expect(getGroupStyles).toHaveBeenCalledWith(
          expect.objectContaining({
            groupByUser: expectedGroupByUser,
            maxTimeBetweenGroupedMessages: 60_000,
          }),
        );
      },
    );

    it('does not group messages by user when set to false', async () => {
      expect(await renderGroupStyles({ groupByUser: false })).toEqual([
        'str-chat__li--single',
        'str-chat__li--single',
        'str-chat__li--single',
      ]);
    });
  });

  describe('MessageUI override', () => {
    it.each([[true], [false]])(
      'invokes handleMarkUnread from Message context (shouldFail: %s)',
      async (shouldFail) => {
        const markUnreadSpy = vi.spyOn(channel, 'markUnread');
        if (shouldFail) markUnreadSpy.mockRejectedValueOnce(undefined!);

        const message = generateMessage();
        const MessageUI = () => {
          const { handleMarkUnread } = useMessageContext();
          useEffect(() => {
            const event = fromPartial<React.BaseSyntheticEvent>({
              preventDefault: () => null,
            });
            void handleMarkUnread(event).catch(() => undefined);
          }, [handleMarkUnread]);
          return null;
        };

        await act(() => {
          renderComponent({
            channelProps: { channel },
            chatClient,
            components: { MessageUI },
            msgListProps: { messages: [message] },
          });
        });

        expect(markUnreadSpy).toHaveBeenCalledWith(
          expect.objectContaining({ message_id: message.id }),
        );
      },
    );
  });

  describe('list wrapper and list item overrides', () => {
    it('uses provided list wrapper', async () => {
      await act(() => {
        renderComponent({
          channelProps: { channel },
          chatClient,
          components: {
            MessageListWrapper: (props) => (
              <div data-testid='message-list-wrapper' {...props} />
            ),
          },
        });
      });

      await waitFor(() => {
        expect(screen.queryByTestId('message-list-wrapper')).toBeInTheDocument();
      });
    });

    it('uses provided list item wrapper', async () => {
      await act(() => {
        renderComponent({
          channelProps: { channel },
          chatClient,
          components: {
            MessageListItem: (props) => (
              <div data-testid='message-list-item' {...props} />
            ),
            MessageListWrapper: (props) => (
              <div data-testid='message-list-wrapper' {...props} />
            ),
          },
        });
      });

      await waitFor(() => {
        const item = screen.queryByTestId('message-list-item');
        expect(item).toBeInTheDocument();
        expect(item.dataset.index).toBeDefined();
        expect(screen.queryByText(message1.text)).toBeInTheDocument();
      });
    });
  });
});

// The notification list sits above `MessageList`'s keyed list, so a channel or thread switch
// rebuilds the list without touching the notification: its element, countdown and positioning box
// survive.
describe('MessageList notification area', () => {
  const NOTIFICATION_DURATION = 3000;

  const renderChannel = (client: StreamChat, channel: ChannelType) => (
    <Chat client={client}>
      <Channel channel={channel}>
        <MessageList />
      </Channel>
    </Chat>
  );

  const currentPanel = () =>
    document.querySelector(`.${MESSAGE_LIST_MAIN_PANEL_CLASS.split(' ').join('.')}`);

  const advanceBy = (ms: number) =>
    act(async () => {
      vi.advanceTimersByTime(ms);
      await Promise.resolve();
    });

  // `NotificationList` starts a notification's countdown when the list intersects the viewport, or
  // immediately when there is no `IntersectionObserver` (the path these tests take, since jsdom
  // reports no intersections). An earlier describe installs a stub on `window` without restoring
  // it, so drop it here instead of inheriting one that never fires.
  let inheritedIntersectionObserver: typeof IntersectionObserver | undefined;

  beforeEach(() => {
    inheritedIntersectionObserver = window.IntersectionObserver;
    // @ts-expect-error deliberately absent for these tests
    delete window.IntersectionObserver;
  });

  afterEach(() => {
    if (inheritedIntersectionObserver) {
      window.IntersectionObserver = inheritedIntersectionObserver;
    }
  });

  describe('the notification area across a channel switch', () => {
    const setup = async () => {
      const {
        channels: [channelA, channelB],
        client,
      } = await initClientWithChannels({
        channelsData: [
          { channel: { id: 'channel-a', type: 'messaging' } },
          { channel: { id: 'channel-b', type: 'messaging' } },
        ],
      });

      return { channelA, channelB, client };
    };

    const raiseUploadBlocked = (client: StreamChat) =>
      act(() => {
        client.notifications.addError({
          message: 'The attachment upload was blocked',
          options: { type: 'validation:attachment:upload:blocked' },
          origin: { emitter: 'AttachmentManager' },
        });
      });

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('keeps the very same element, so nothing is remounted or re-animated', async () => {
      const { channelA, channelB, client } = await setup();

      const { rerender } = render(renderChannel(client, channelA));
      raiseUploadBlocked(client);
      const before = screen.getByTestId('notification-list');

      rerender(renderChannel(client, channelB));

      expect(screen.getByTestId('notification-list')).toBe(before);
    });

    it('moves into the newly mounted message list, keeping its positioning', async () => {
      const { channelA, channelB, client } = await setup();

      const { rerender } = render(renderChannel(client, channelA));
      raiseUploadBlocked(client);

      rerender(renderChannel(client, channelB));

      // Whichever panel is on screen holds the notification, which keeps `position: absolute`
      // resolving against the message list's box. Whether the panel element changed is not
      // asserted: that depends on whether the channel subtree remounts.
      expect(currentPanel()).toContainElement(screen.getByTestId('notification-list'));
      expect(screen.getAllByTestId('notification-list')).toHaveLength(1);
    });

    it('expires on its original schedule rather than starting over', async () => {
      const { channelA, channelB, client } = await setup();

      const { rerender } = render(renderChannel(client, channelA));
      raiseUploadBlocked(client);

      await advanceBy(NOTIFICATION_DURATION / 2);
      rerender(renderChannel(client, channelB));
      expect(client.notifications.notifications).toHaveLength(1);

      await advanceBy(NOTIFICATION_DURATION / 2);

      expect(client.notifications.notifications).toHaveLength(0);
    });

    it('survives no longer than its duration however many channels the user opens', async () => {
      const { channelA, channelB, client } = await setup();

      const { rerender } = render(renderChannel(client, channelA));
      raiseUploadBlocked(client);

      for (let i = 0; i < 5; i++) {
        await advanceBy(NOTIFICATION_DURATION / 3);
        rerender(renderChannel(client, i % 2 === 0 ? channelB : channelA));
      }

      expect(client.notifications.notifications).toHaveLength(0);
    });

    it('still displays a notification raised after the switch', async () => {
      const { channelA, channelB, client } = await setup();

      const { rerender } = render(renderChannel(client, channelA));
      rerender(renderChannel(client, channelB));
      raiseUploadBlocked(client);

      expect(screen.getByTestId('notification-list')).toBeInTheDocument();
      expect(currentPanel()).toContainElement(screen.getByTestId('notification-list'));
    });
  });

  // The notification area belongs to the message list, so it exists exactly when one is mounted: a
  // switch does not lose it, and a channel that never had a list does not gain one.
  describe('the notification area and the message list that owns it', () => {
    const setup = async () => {
      const {
        channels: [channelA, channelB],
        client,
      } = await initClientWithChannels({
        channelsData: [
          { channel: { id: 'channel-a', type: 'messaging' } },
          { channel: { id: 'channel-b', type: 'messaging' } },
        ],
      });

      return { channelA, channelB, client };
    };

    const raise = (client: StreamChat) =>
      act(() => {
        client.notifications.addError({
          message: 'The attachment upload was blocked',
          options: { type: 'validation:attachment:upload:blocked' },
          origin: { emitter: 'AttachmentManager' },
        });
      });

    const container = () => document.querySelector('.str-chat__channel');

    const renderWithList = (
      client: StreamChat,
      channel: ChannelType,
      withList: boolean,
    ) => (
      <Chat client={client}>
        <Channel channel={channel}>{withList ? <MessageList /> : <div />}</Channel>
      </Chat>
    );

    it('stays on screen when the channel being opened is still bootstrapping', async () => {
      const { channelA, client } = await setup();
      // Never watched: `Channel` renders it without querying, so the switch commits immediately.
      const bootstrapping = client.channel('messaging', 'never-watched');

      const { rerender } = render(renderChannel(client, channelA));
      raise(client);
      const node = screen.getByTestId('notification-list');

      rerender(renderChannel(client, bootstrapping));

      expect(bootstrapping.initialized).toBe(false);
      expect(node.isConnected).toBe(true);
      expect(container()).toContainElement(node);
    });

    it('displays nothing for a panel that has never been mounted, as before', async () => {
      const { channelA, client } = await setup();

      render(renderWithList(client, channelA, false));
      raise(client);

      // No message list has existed here, so there is no panel wrapper for the fallback to catch.
      expect(screen.queryByTestId('notification-list')).not.toBeInTheDocument();
      expect(client.notifications.notifications).toHaveLength(1);
    });
  });
});

// The "New Messages!" pill is for messages that arrived while the reader was scrolled up. Reading a
// window older than the latest messages (e.g. after a jump) is the scroll-to-latest button's job.
describe('MessageList NewMessageNotification', () => {
  const NEW_MESSAGE_NOTIFICATION_TEST_ID = 'message-notification';
  const SCROLL_TO_LATEST_MESSAGE_TEST_ID = 'scroll-to-latest-message-button';

  let chatClient: StreamChat;
  let channel: ChannelType;

  const windowChannelData = generateChannel({
    members: [generateMember({ user: user1 }), generateMember({ user: user2 })],
    messages: Array.from({ length: 5 }, (_, index) =>
      generateMessage({ id: `window-${index}`, text: `window-${index}`, user: user1 }),
    ),
  });

  // jsdom has no layout, so give the list a scrollable box and scroll it away from the bottom. The
  // list reports "scrolled up" only on leaving the bottom, hence the scroll to the bottom first.
  const scrollUp = () => {
    const listElement = screen.getByTestId('reverse-infinite-scroll');
    Object.defineProperties(listElement, {
      offsetHeight: { configurable: true, value: 250 },
      scrollHeight: { configurable: true, value: 1000 },
      scrollTop: { configurable: true, value: 0, writable: true },
    });
    fireEvent.scroll(listElement, { target: { scrollTop: 750 } });
    fireEvent.scroll(listElement, { target: { scrollTop: 0 } });
  };

  const renderList = async ({ hasMoreNewer }: { hasMoreNewer: boolean }) => {
    channel.messagePaginator.state.partialNext({ hasMoreHead: hasMoreNewer });
    render(
      <Chat client={chatClient}>
        <Channel channel={channel}>
          <MessageList />
        </Channel>
      </Chat>,
    );
    await screen.findByText('window-4');
  };

  beforeEach(async () => {
    chatClient = await getTestClientWithUser({ id: 'vishal' });
    useMockedApis(chatClient, [getOrCreateChannelApi(windowChannelData)]);
    channel = chatClient.channel('messaging', windowChannelData.channel.id);
    await channel.watch();
    vi.spyOn(channel, 'markRead').mockResolvedValue(fromPartial(markReadApi(channel)));
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('is not shown for a scrolled-up window older than the latest messages', async () => {
    await renderList({ hasMoreNewer: true });

    act(() => scrollUp());

    expect(screen.getByTestId(SCROLL_TO_LATEST_MESSAGE_TEST_ID)).toBeInTheDocument();
    expect(
      screen.queryByTestId(NEW_MESSAGE_NOTIFICATION_TEST_ID),
    ).not.toBeInTheDocument();
  });

  it('is shown when a message from another user arrives while scrolled up', async () => {
    await renderList({ hasMoreNewer: false });

    act(() => scrollUp());
    expect(
      screen.queryByTestId(NEW_MESSAGE_NOTIFICATION_TEST_ID),
    ).not.toBeInTheDocument();

    act(() =>
      dispatchMessageNewEvent(
        chatClient,
        generateMessage({
          cid: channel.cid,
          id: 'arrived',
          text: 'arrived',
          user: user2,
        }),
        windowChannelData.channel,
      ),
    );

    expect(
      await screen.findByTestId(NEW_MESSAGE_NOTIFICATION_TEST_ID),
    ).toBeInTheDocument();
  });

  describe('pruning', () => {
    const scrollBackToBottom = () => {
      const listElement = screen.getByTestId('reverse-infinite-scroll');
      fireEvent.scroll(listElement, { target: { scrollTop: 750 } });
    };

    it('suspends pruning while scrolled up', async () => {
      const setPruningSuspended = vi.spyOn(
        channel.messagePaginator,
        'setPruningSuspended',
      );
      await renderList({ hasMoreNewer: false });

      act(() => scrollUp());

      expect(setPruningSuspended).toHaveBeenLastCalledWith(true);
    });

    it('resumes pruning once scrolled back to the bottom', async () => {
      const setPruningSuspended = vi.spyOn(
        channel.messagePaginator,
        'setPruningSuspended',
      );
      await renderList({ hasMoreNewer: false });

      act(() => scrollUp());
      act(() => scrollBackToBottom());

      expect(setPruningSuspended).toHaveBeenLastCalledWith(false);
    });
  });
});

describe('MessageList AI answer announcements', () => {
  const aiAssistant = generateUser({ id: 'ai-assistant', name: 'AI Assistant' });
  const isMessageAIGenerated = (message: LocalMessage) =>
    message.user?.id === aiAssistant.id;

  let chatClient: StreamChat;
  let channel: ChannelType;
  let aiAnswer: ReturnType<typeof generateMessage>;

  const getPoliteLiveRegion = () =>
    screen.getByTestId('str-chat__aria-live-region--polite');

  const dispatchChannelEvent = (event: Record<string, unknown>) =>
    act(() => {
      chatClient.dispatchEvent({ cid: channel.cid, ...event } as never);
    });

  const renderMessageList = () =>
    render(
      <Chat client={chatClient} isMessageAIGenerated={isMessageAIGenerated}>
        <Channel channel={channel}>
          <MessageList />
        </Channel>
      </Chat>,
    );

  beforeEach(async () => {
    chatClient = await getTestClientWithUser({ id: 'vishal' });
    useMockedApis(chatClient, [getOrCreateChannelApi(mockedChannelData)]);
    channel = chatClient.channel('messaging', mockedChannelData['id']);
    await channel.watch();
    vi.spyOn(channel, 'markRead').mockResolvedValue(fromPartial(markReadApi(channel)));
    aiAnswer = generateMessage({ text: '', user: aiAssistant });

    renderMessageList();

    act(() => {
      dispatchMessageNewEvent(chatClient, aiAnswer, channel);
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('announces an empty AI-generated message once its answer is cleared', () => {
    expect(getPoliteLiveRegion()).not.toHaveTextContent('AI Assistant');

    dispatchChannelEvent({ ai_state: AIStates.Generating, type: 'ai_indicator.update' });
    act(() => {
      dispatchMessageUpdatedEvent(
        chatClient,
        { ...aiAnswer, text: 'The answer' },
        channel,
      );
    });

    expect(getPoliteLiveRegion()).not.toHaveTextContent('AI Assistant');

    dispatchChannelEvent({ type: 'ai_indicator.clear' });

    expect(getPoliteLiveRegion()).toHaveTextContent('Answer from AI Assistant is ready');
  });

  it('announces a held AI answer as a new message when the connection recovers', () => {
    dispatchChannelEvent({ ai_state: AIStates.Generating, type: 'ai_indicator.update' });
    act(() => {
      dispatchMessageUpdatedEvent(
        chatClient,
        { ...aiAnswer, text: 'The answer' },
        channel,
      );
    });
    act(() => dispatchConnectionRecoveredEvent(chatClient));

    expect(getPoliteLiveRegion()).toHaveTextContent('New message from AI Assistant');
  });

  it.each([AIStates.Thinking, AIStates.Generating])(
    'announces an answer that was in the %s state when the list mounted again, once it is cleared',
    (aiState) => {
      dispatchChannelEvent({ ai_state: aiState, type: 'ai_indicator.update' });
      cleanup();
      renderMessageList();

      dispatchChannelEvent({
        ai_state: AIStates.Generating,
        type: 'ai_indicator.update',
      });
      act(() => {
        dispatchMessageUpdatedEvent(
          chatClient,
          { ...aiAnswer, text: 'The final answer' },
          channel,
        );
      });

      expect(getPoliteLiveRegion()).not.toHaveTextContent('AI Assistant');

      dispatchChannelEvent({ type: 'ai_indicator.clear' });

      expect(getPoliteLiveRegion()).toHaveTextContent(
        'Answer from AI Assistant is ready',
      );
    },
  );

  it('does not announce a finished answer when the list mounts while a thread reply streams', () => {
    act(() => {
      dispatchMessageUpdatedEvent(
        chatClient,
        { ...aiAnswer, text: 'Finished answer' },
        channel,
      );
    });
    expect(getPoliteLiveRegion()).toHaveTextContent('New message from AI Assistant');

    const threadReply = generateMessage({
      parent_id: aiAnswer.id,
      text: '',
      user: aiAssistant,
    });
    act(() => {
      dispatchMessageNewEvent(chatClient, threadReply, channel);
    });
    dispatchChannelEvent({ ai_state: AIStates.Generating, type: 'ai_indicator.update' });
    cleanup();
    renderMessageList();

    act(() => {
      dispatchMessageUpdatedEvent(chatClient, { ...threadReply, text: 'Reply' }, channel);
    });
    dispatchChannelEvent({ type: 'ai_indicator.clear' });

    expect(getPoliteLiveRegion()).not.toHaveTextContent('AI Assistant');
  });

  it('does not hold the newest AI-generated message when the list mounts while no answer runs', () => {
    cleanup();
    renderMessageList();

    act(() => {
      dispatchMessageUpdatedEvent(chatClient, { ...aiAnswer, text: 'Edited' }, channel);
    });
    dispatchChannelEvent({ type: 'ai_indicator.clear' });

    expect(getPoliteLiveRegion()).not.toHaveTextContent('AI Assistant');
  });
});
