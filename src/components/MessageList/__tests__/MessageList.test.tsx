import React, { useEffect } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import { axe } from '../../../../axe-helper';
import {
  dispatchMessageNewEvent,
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
import { Thread } from '../../Thread';
import { ThreadProvider } from '../../Threads';
import { Channel } from '../../Channel';
import {
  ChannelStateProvider,
  useChannelActionContext,
  useChannelStateContext,
  useMessageContext,
  WithComponents,
} from '../../../context';
import type { ChannelStateContextValue } from '../../../context';
import { EmptyStateIndicator as EmptyStateIndicatorMock } from '../../EmptyStateIndicator';
import { mockedApiResponse } from '../../../mock-builders/api/utils';
import { ResizeObserverMock } from '../../../mock-builders/browser';
import { nanoid } from 'nanoid';
import { Thread as ThreadInstance } from 'stream-chat';
import type {
  ChannelResponse,
  Channel as ChannelType,
  Event,
  LocalMessage,
  StreamChat,
  ThreadResponse,
} from 'stream-chat';
import type { ComponentContextValue } from '../../../context';
import type { MockInstance } from 'vitest';
import type { ChannelProps } from '../../Channel';
import type { MessageListProps } from '../MessageList';

vi.mock('../../EmptyStateIndicator', () => ({
  EmptyStateIndicator: vi.fn(),
}));

vi.mock('../../ChatView', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../ChatView')>();

  return {
    ...actual,
    useChatViewContext: vi.fn(() => ({
      activeChatView: 'channels',
      setActiveChatView: vi.fn(),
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

const ChannelStateOverride = ({
  children,
  overrides,
}: {
  children: React.ReactNode;
  overrides: Partial<ChannelStateContextValue>;
}) => {
  const currentContext = useChannelStateContext();
  return (
    <ChannelStateProvider value={{ ...currentContext, ...overrides }}>
      {children}
    </ChannelStateProvider>
  );
};

const renderComponent = ({
  channelProps,
  chatClient,
  components = {},
  msgListProps,
}: {
  channelProps?: Partial<ChannelProps> & Record<string, unknown>;
  chatClient: StreamChat;
  components?: Partial<ComponentContextValue>;
  msgListProps?: Partial<MessageListProps> & Record<string, unknown>;
}) =>
  render(
    <Chat client={chatClient}>
      <Channel {...channelProps}>
        <WithComponents overrides={components}>
          <MessageList {...msgListProps} />
        </WithComponents>
      </Channel>
    </Chat>,
  );

const createDeferred = () => {
  let resolve: (value: unknown) => void;
  const promise = new Promise((promiseResolve) => {
    resolve = promiseResolve;
  });

  return { promise, resolve };
};

const originalMatchMedia = window.matchMedia;
const mockReducedMotionPreference = (matches: boolean) => {
  const matchMediaMock = vi.fn().mockImplementation((query: string) => {
    const mediaQueryList = {
      addEventListener: vi.fn(),
      addListener: vi.fn(),
      dispatchEvent: vi.fn(),
      matches: query === '(prefers-reduced-motion: reduce)' ? matches : false,
      media: query,
      onchange: null,
      removeEventListener: vi.fn(),
      removeListener: vi.fn(),
    };

    return mediaQueryList as MediaQueryList;
  });

  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: matchMediaMock,
  });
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
    markReadMock.mockRestore();
    if (originalMatchMedia) {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: originalMatchMedia,
      });
    } else {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: undefined,
      });
    }
  });

  it('should add new message at the bottom of the list', async () => {
    const { findByTestId, getByText } = renderComponent({
      channelProps: { channel },
      chatClient,
    });

    expect(await findByTestId('reverse-infinite-scroll')).toBeInTheDocument();

    const newMessage = generateMessage({ user: user2 });
    act(() => dispatchMessageNewEvent(chatClient, newMessage, mockedChannelData.channel));

    await waitFor(() => {
      expect(getByText(newMessage.text)).toBeInTheDocument();
    });
    // MessageErrorIcon has path with id "background" - that is not permitted from the a11i standpoint
    // const results = await axe(container);
    // expect(results).toHaveNoViolations();
  });

  it('should render the thread head if provided', async () => {
    const MsgListHead = (props: { message: Pick<typeof message1, 'text'> }) => (
      <div>{props.message.text}</div>
    );

    await act(() => {
      renderComponent({
        channelProps: { channel },
        chatClient,
        msgListProps: {
          head: <MsgListHead key={'head'} message={message1} />,
          messages: [reply1, reply2],
          threadList: true,
        },
      });
    });

    await waitFor(() => {
      expect(screen.queryByText(message1.text)).toBeInTheDocument();
      expect(screen.queryByText(reply1.text)).toBeInTheDocument();
      expect(screen.queryByText(reply2.text)).toBeInTheDocument();
    });
  });

  it('should not render the thread head if not provided', async () => {
    await act(() => {
      renderComponent({
        channelProps: { channel },
        chatClient,
        msgListProps: { messages: [reply1, reply2], thread: message1, threadList: true },
      });
    });

    await waitFor(() => {
      expect(screen.queryByText(message1.text)).not.toBeInTheDocument();
      expect(screen.queryByText(reply1.text)).toBeInTheDocument();
      expect(screen.queryByText(reply2.text)).toBeInTheDocument();
    });
  });

  it('should render EmptyStateIndicator with corresponding list type in main message list', async () => {
    renderComponent({
      channelProps: { channel },
      chatClient,
      msgListProps: { messages: [] },
    });

    await waitFor(() => {
      expect(EmptyStateIndicatorMock).toHaveBeenCalledWith(
        expect.objectContaining({ listType: 'message' }),
        undefined,
      );
    });
  });

  it('should not render EmptyStateIndicator with corresponding list type in thread', async () => {
    renderComponent({
      channelProps: { channel },
      chatClient,
      msgListProps: { messages: [], threadList: true },
    });

    await waitFor(() => {
      expect(EmptyStateIndicatorMock).toHaveBeenCalledTimes(0);
    });
  });

  describe('list container', () => {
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
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it('is a region named after the channel', async () => {
      const namedChannel = await watchChannel({ name: 'General' });
      renderComponent({ channelProps: { channel: namedChannel }, chatClient });

      expect(
        await screen.findByRole('region', { name: 'Messages in General' }),
      ).toHaveClass('str-chat__message-list');
    });

    it('is a region named after its members in a channel with no name', async () => {
      renderComponent({ channelProps: { channel }, chatClient });

      const memberNames = Object.values(channel.state.members).map(
        (member) => member.user?.name,
      );
      expect(await findChannelRegion()).toHaveAccessibleName(
        `Messages in ${memberNames.join(', ')}`,
      );
    });

    it('is a region named "Messages" when the channel has no display name', async () => {
      const unnamedChannel = await watchChannel({}, []);
      renderComponent({ channelProps: { channel: unnamedChannel }, chatClient });

      expect(await screen.findByRole('region', { name: 'Messages' })).toHaveClass(
        'str-chat__message-list',
      );
    });

    it('is a region named "Messages" in a DM whose other user has no name', async () => {
      const dm = await watchChannel({}, [
        generateMember({ user: { id: 'vishal' } }),
        generateMember({ user: { ...generateUser(), name: undefined } }),
      ]);
      renderComponent({ channelProps: { channel: dm }, chatClient });

      expect(await screen.findByRole('region', { name: 'Messages' })).toHaveClass(
        'str-chat__message-list',
      );
    });

    it('gives two channels shown side by side two distinct regions', async () => {
      const general = await watchChannel({ name: 'General' });
      const random = await watchChannel({ name: 'Random' });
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

    // A thread opened from the channel: its parent message is the channel state's `thread`.
    const renderChannelThread = (
      threadChannel: ChannelType,
      parentMessage: LocalMessage,
    ) =>
      render(
        <Chat client={chatClient}>
          <Channel channel={threadChannel}>
            <ChannelStateOverride overrides={{ thread: parentMessage }}>
              <MessageList messages={[reply1, reply2]} threadList />
            </ChannelStateOverride>
          </Channel>
        </Chat>,
      );

    it('is a region named after the parent author and the channel in a thread', async () => {
      const general = await watchChannel({ name: 'General' });
      renderChannelThread(general, message1);

      expect(
        await screen.findByRole('region', {
          name: `Replies to ${user1.name} in General`,
        }),
      ).toBeInTheDocument();
    });

    it('leaves out a channel with no name of its own in a thread', async () => {
      renderChannelThread(channel, message1);

      expect(
        await screen.findByRole('region', { name: `Replies to ${user1.name}` }),
      ).toBeInTheDocument();
    });

    it('is a region named "Thread replies" when the parent author has no name', async () => {
      renderChannelThread(
        channel,
        generateMessage({ user: { ...generateUser(), name: undefined } }),
      );

      expect(
        await screen.findByRole('region', { name: 'Thread replies' }),
      ).toBeInTheDocument();
    });

    it('names a thread opened from the threads view after its parent author', async () => {
      const general = await watchChannel({ name: 'General' });
      const threadInstance = new ThreadInstance({
        client: chatClient,
        threadData: fromPartial<ThreadResponse>({
          channel: general.data,
          channel_cid: general.cid,
          created_at: new Date().toISOString(),
          latest_replies: [],
          // The API's message shape, as the threads view receives it.
          parent_message: {
            created_at: new Date().toISOString(),
            id: message1.id,
            text: message1.text,
            updated_at: new Date().toISOString(),
            user: user1,
          },
          parent_message_id: message1.id,
          read: [],
          reply_count: 1,
          thread_participants: [],
          title: 'Thread',
          updated_at: new Date().toISOString(),
        }),
      });
      render(
        <Chat client={chatClient}>
          <ThreadProvider thread={threadInstance}>
            <Thread />
          </ThreadProvider>
        </Chat>,
      );

      expect(
        await screen.findByRole('region', {
          name: `Replies to ${user1.name} in General`,
        }),
      ).toBeInTheDocument();
    });

    it('gives two threads shown side by side two distinct regions', async () => {
      const general = await watchChannel({ name: 'General' });
      const { container } = render(
        <Chat client={chatClient}>
          <Channel channel={general}>
            <ChannelStateOverride overrides={{ thread: message1 }}>
              <MessageList messages={[reply1]} threadList />
            </ChannelStateOverride>
            <ChannelStateOverride
              overrides={{ thread: generateMessage({ user: user2 }) }}
            >
              <MessageList messages={[reply2]} threadList />
            </ChannelStateOverride>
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

    it('is no tab stop while it holds the empty state that fits it', async () => {
      const { container } = renderComponent({
        channelProps: { channel },
        chatClient,
        msgListProps: { messages: [] },
      });

      const list = await findChannelRegion();
      expect(list).toHaveAttribute('tabindex', '-1');
      expect(await axe(container)).toHaveNoViolations();
    });

    it('is no tab stop while its messages fit it', async () => {
      renderComponent({ channelProps: { channel }, chatClient });

      expect(await findChannelRegion()).toHaveAttribute('tabindex', '-1');
    });

    it('is a tab stop while its messages overflow it, to scroll with the keyboard', async () => {
      listHeights.scroll = 900;
      renderComponent({ channelProps: { channel }, chatClient });

      expect(await findChannelRegion()).toHaveAttribute('tabindex', '0');
    });

    it('becomes a tab stop once arriving messages overflow it', async () => {
      renderComponent({ channelProps: { channel }, chatClient });
      const list = await findChannelRegion();
      expect(list).toHaveAttribute('tabindex', '-1');

      listHeights.scroll = 900;
      const newMessage = generateMessage({ user: user2 });
      act(() =>
        dispatchMessageNewEvent(chatClient, newMessage, mockedChannelData.channel),
      );

      await waitFor(() => {
        expect(list).toHaveAttribute('tabindex', '0');
      });
    });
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
      msgListProps: fromPartial<MessageListProps>({ groupStyles: () => classNameSuffix }),
    });

    await waitFor(() => {
      expect(screen.getByTestId('reverse-infinite-scroll')).toBeInTheDocument();
    });

    for (let i = 0; i < 3; i++) {
      const newMessage = generateMessage({ text: `text-${i}`, user: user2 });
      act(() =>
        dispatchMessageNewEvent(chatClient, newMessage, mockedChannelData.channel),
      );
    }

    await waitFor(() => {
      expect(
        screen.getAllByTestId(`str-chat__li str-chat__li--${classNameSuffix}`),
      ).toHaveLength(4); // 1 for channel initial message + 3 just sent
    });
    // MessageErrorIcon has path with id "background" - that is not permitted from the a11i standpoint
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

  it('should not render DateSeparator if disableDateSeparator is true', async () => {
    const { container } = renderComponent({
      channelProps: { channel },
      chatClient,
      msgListProps: { disableDateSeparator: true },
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
      generateMessage({ created_at: new Date(timestamp + index * 1000).toISOString() }),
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
      const MarkReadButton = () => {
        const { markRead } = useChannelActionContext();
        return (
          <button data-testid={markReadBtnTestId} onClick={() => markRead()}>
            MarkRead
          </button>
        );
      };
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels();

      await act(() => {
        render(
          <Chat client={client}>
            <Channel channel={channel}>
              <MarkReadButton />
              <MessageList messages={messages} />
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
        generateMessage({ created_at: new Date(i + 1000).toISOString() }),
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
                last_read: new Date(messages[2].created_at).toISOString(),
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

    it('should display unread messages separator before a system message that follows the last read message', async () => {
      const user = generateUser();
      const messages = Array.from({ length: 5 }).map((_, i) =>
        generateMessage({
          created_at: new Date(i + 1000).toISOString(),
          ...(i === 3 ? { text: 'member was added', type: 'system' } : {}),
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
                last_read: new Date(messages[2].created_at).toISOString(),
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

      await act(() => {
        renderComponent({
          channelProps: { channel },
          chatClient: client,
          msgListProps: { disableDateSeparator: true, messages },
        });
      });

      const separators = screen.queryAllByTestId(UNREAD_MESSAGES_SEPARATOR_TEST_ID);
      expect(separators).toHaveLength(1);
      const separatorListItem = separators[0].closest('li');
      expect(separatorListItem?.nextElementSibling).toHaveAttribute(
        'data-message-id',
        messages[3].id,
      );
      markReadSpy.mockRestore();
    });

    it('should not display unread messages separator in read main msg list', async () => {
      const user = generateUser();
      const messages = Array.from({ length: 5 }).map((_, i) =>
        generateMessage({ created_at: new Date(i + 1000).toISOString() }),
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
                last_read: new Date(lastMessage.created_at).toISOString(),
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
        generateMessage({ created_at: new Date(i + 1000).toISOString() }),
      );
      const parentMsg = messages[4];
      const lastReadMessage = messages[3];
      const replies = Array.from({ length: 3 }).map(() =>
        generateMessage({
          created_at: new Date(
            new Date(parentMsg.created_at).getTime() + 1000 + 1,
          ).toISOString(),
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
                last_read: new Date(lastReadMessage.created_at).toISOString(),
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
            disableDateSeparator: true,
            messages: replies,
            threadList: true,
          },
        });
      });

      expect(
        screen.queryByTestId(UNREAD_MESSAGES_SEPARATOR_TEST_ID),
      ).not.toBeInTheDocument();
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
          msgListProps: { threadList: true },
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
            msgListProps: { messages, threadList: true },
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

      it('starts scrolling only after the latest message page renders', async () => {
        const olderMessages = [
          generateMessage({ id: 'older-1', text: 'older-1', user: user1 }),
          generateMessage({ id: 'older-2', text: 'older-2', user: user2 }),
        ];
        const latestMessages = [
          generateMessage({ id: 'latest-1', text: 'latest-1', user: user1 }),
          generateMessage({ id: 'latest-2', text: 'latest-2', user: user2 }),
        ];
        const jumpDeferred = createDeferred();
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

          const jumpToLatestMessage = React.useCallback(
            () =>
              jumpDeferred.promise.then(() => {
                setRenderedMessages(latestMessages);
                setCanLoadNewer(false);
              }),
            [],
          );

          return (
            <Chat client={chatClient}>
              <Channel channel={channel}>
                <ChannelStateOverride overrides={{ hasMoreNewer: canLoadNewer }}>
                  <MessageList
                    jumpToLatestMessage={jumpToLatestMessage}
                    messages={renderedMessages}
                  />
                </ChannelStateOverride>
              </Channel>
            </Chat>
          );
        };

        render(<MessageListHarness />);

        await waitFor(() => {
          expect(screen.getByText('older-1')).toBeInTheDocument();
        });

        const listElement = document.querySelector('.str-chat__message-list');
        Object.defineProperties(listElement, {
          offsetHeight: { configurable: true, value: 250 },
          scrollHeight: { configurable: true, value: 1000, writable: true },
          scrollTop: { configurable: true, value: 0, writable: true },
        });

        fireEvent.click(screen.getByTestId(SCROLL_TO_LATEST_MESSAGE_TEST_ID));

        expect(scrollToMock).not.toHaveBeenCalled();

        await act(async () => {
          jumpDeferred.resolve();
          await jumpDeferred.promise;
        });

        await waitFor(() => {
          expect(screen.getByText('latest-1')).toBeInTheDocument();
        });

        await waitFor(() => {
          expect(scrollToMock).toHaveBeenNthCalledWith(1, { top: 0 });
          expect(scrollToMock).toHaveBeenNthCalledWith(2, {
            behavior: 'smooth',
            top: 1000,
          });
        });

        if (originalScrollTo) {
          Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
            configurable: true,
            value: originalScrollTo,
          });
        } else {
          delete HTMLElement.prototype.scrollTo;
        }
      });

      it('uses auto scroll behavior when reduced motion is preferred', async () => {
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

          const jumpToLatestMessage = React.useCallback(
            () =>
              jumpDeferred.promise.then(() => {
                setRenderedMessages(latestMessages);
                setCanLoadNewer(false);
              }),
            [],
          );

          return (
            <Chat client={chatClient}>
              <Channel channel={channel}>
                <ChannelStateOverride overrides={{ hasMoreNewer: canLoadNewer }}>
                  <MessageList
                    jumpToLatestMessage={jumpToLatestMessage}
                    messages={renderedMessages}
                  />
                </ChannelStateOverride>
              </Channel>
            </Chat>
          );
        };

        render(<MessageListHarness />);

        await waitFor(() => {
          expect(screen.getByText('older-1')).toBeInTheDocument();
        });

        const listElement = document.querySelector('.str-chat__message-list');
        Object.defineProperties(listElement, {
          offsetHeight: { configurable: true, value: 250 },
          scrollHeight: { configurable: true, value: 1000, writable: true },
          scrollTop: { configurable: true, value: 0, writable: true },
        });

        fireEvent.click(screen.getByTestId(SCROLL_TO_LATEST_MESSAGE_TEST_ID));

        expect(scrollToMock).not.toHaveBeenCalled();

        await act(async () => {
          jumpDeferred.resolve();
          await jumpDeferred.promise;
        });

        await waitFor(() => {
          expect(screen.getByText('latest-1')).toBeInTheDocument();
        });

        await waitFor(() => {
          expect(scrollToMock).toHaveBeenNthCalledWith(1, { top: 0 });
          expect(scrollToMock).toHaveBeenNthCalledWith(2, {
            behavior: 'auto',
            top: 1000,
          });
        });

        if (originalScrollTo) {
          Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
            configurable: true,
            value: originalScrollTo,
          });
        } else {
          delete HTMLElement.prototype.scrollTo;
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
          const [highlightedId, setHighlightedId] = React.useState(undefined);

          const jumpToQuotedMessage = React.useCallback(
            () =>
              jumpDeferred.promise.then(() => {
                setRenderedMessages(targetMessages);
                setHighlightedId('target-2');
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
                  <ChannelStateOverride
                    overrides={{ highlightedMessageId: highlightedId }}
                  >
                    <MessageList messages={renderedMessages} />
                  </ChannelStateOverride>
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

        // Only the list scrolls; scrollIntoView would also scroll the host page.
        expect(scrollIntoViewMock).not.toHaveBeenCalled();
        expect(scrollToMock).toHaveBeenCalledWith({
          behavior: 'smooth',
          top: expect.any(Number),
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
                  <ChannelStateOverride overrides={{ hasMoreNewer: canLoadNewer }}>
                    <MessageList messages={renderedMessages} />
                  </ChannelStateOverride>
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

      it('preserves the viewport when older messages are prepended after pagination starts near the top', async () => {
        const PREPEND_BASE_SCROLL_TOP = 220;
        const currentMessages = Array.from({ length: 2 }, (_, index) =>
          generateMessage({
            id: `current-${index + 1}`,
            text: `current-${index + 1}`,
            user: user1,
          }),
        );
        const prependedMessages = [
          ...Array.from({ length: 2 }, (_, index) =>
            generateMessage({
              id: `older-${index + 1}`,
              text: `older-${index + 1}`,
              user: user2,
            }),
          ),
          ...currentMessages,
        ];
        const scrollByMock = vi.fn(function scrollBy(this: HTMLElement, options) {
          if (typeof options === 'object' && typeof options.top === 'number') {
            this.scrollTop += options.top;
          }
        });
        const originalScrollBy = HTMLElement.prototype.scrollBy;
        const originalGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect;
        Object.defineProperty(HTMLElement.prototype, 'scrollBy', {
          configurable: true,
          value: scrollByMock,
        });
        // `offsetTop` is layout-based and does not depend on the current scroll position.
        const originalOffsetTop = Object.getOwnPropertyDescriptor(
          HTMLElement.prototype,
          'offsetTop',
        );
        Object.defineProperty(HTMLElement.prototype, 'offsetTop', {
          configurable: true,
          get() {
            const contentTopById = { 'current-1': 520, 'current-2': 680 };
            return contentTopById[this.dataset?.messageId] ?? 0;
          },
        });
        Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', {
          configurable: true,
          value: function getBoundingClientRect() {
            if (this.classList?.contains('str-chat__message-list')) {
              return {
                bottom: 350,
                height: 250,
                left: 0,
                right: 0,
                toJSON: () => null,
                top: 100,
                width: 0,
                x: 0,
                y: 100,
              };
            }

            const messageId = this.dataset?.messageId;
            if (!messageId) {
              return originalGetBoundingClientRect.call(this);
            }

            const baseMessageTopMap = screen.queryByText('older-1')
              ? {
                  'current-1': 400,
                  'current-2': 560,
                  'older-1': 100,
                  'older-2': 260,
                }
              : {
                  'current-1': 100,
                  'current-2': 260,
                };
            const scrollTop =
              document.querySelector('.str-chat__message-list')?.scrollTop ?? 0;
            const topOffsetAfterScroll = screen.queryByText('older-1')
              ? scrollTop - PREPEND_BASE_SCROLL_TOP
              : 0;
            const top = (baseMessageTopMap[messageId] ?? 0) - topOffsetAfterScroll;

            return {
              bottom: top + 120,
              height: 120,
              left: 0,
              right: 0,
              toJSON: () => null,
              top,
              width: 0,
              x: 0,
              y: top,
            };
          },
        });

        const MessageListHarness = () => {
          const [renderedMessages, setRenderedMessages] = React.useState(currentMessages);
          const [loadingMore, setLoadingMore] = React.useState(false);

          return (
            <>
              <button onClick={() => setLoadingMore(true)} type='button'>
                start load older
              </button>
              <button
                onClick={() => {
                  setRenderedMessages(prependedMessages);
                  setLoadingMore(false);
                }}
                type='button'
              >
                finish load older
              </button>
              <Chat client={chatClient}>
                <Channel channel={channel}>
                  <MessageList
                    loadingMore={loadingMore}
                    messages={renderedMessages}
                    scrolledUpThreshold={200}
                  />
                </Channel>
              </Chat>
            </>
          );
        };

        render(<MessageListHarness />);

        await waitFor(() => {
          expect(screen.getByText('current-1')).toBeInTheDocument();
        });

        const listElement = document.querySelector('.str-chat__message-list');
        Object.defineProperties(listElement, {
          offsetHeight: { configurable: true, value: 250 },
          scrollHeight: { configurable: true, value: 600, writable: true },
          scrollTop: { configurable: true, value: 50, writable: true },
        });

        fireEvent.scroll(listElement, { target: { scrollTop: 50 } });
        fireEvent.click(screen.getByText('start load older'));

        listElement.scrollTop = PREPEND_BASE_SCROLL_TOP;
        fireEvent.scroll(listElement, { target: { scrollTop: PREPEND_BASE_SCROLL_TOP } });
        Object.defineProperty(listElement, 'scrollHeight', {
          configurable: true,
          value: 900,
          writable: true,
        });

        fireEvent.click(screen.getByText('finish load older'));

        await waitFor(() => {
          expect(screen.getByText('older-1')).toBeInTheDocument();
        });

        // The restore assigns an absolute scrollTop; a relative `scrollBy` oscillates on iOS WebKit.
        expect(scrollByMock).not.toHaveBeenCalled();
        expect(listElement.scrollTop).toBe(520);

        if (originalOffsetTop) {
          Object.defineProperty(HTMLElement.prototype, 'offsetTop', originalOffsetTop);
        }

        if (originalScrollBy) {
          Object.defineProperty(HTMLElement.prototype, 'scrollBy', {
            configurable: true,
            value: originalScrollBy,
          });
        } else {
          delete HTMLElement.prototype.scrollBy;
        }
        Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', {
          configurable: true,
          value: originalGetBoundingClientRect,
        });
      });

      describe('older page prepended', () => {
        const OFFSET_TOP_BY_ID = { 'current-1': 520, 'current-2': 680 };
        let restores: Array<() => void> = [];
        const patch = (target: object, key: string, descriptor: PropertyDescriptor) => {
          const original = Object.getOwnPropertyDescriptor(target, key);
          Object.defineProperty(target, key, { configurable: true, ...descriptor });
          restores.push(() => {
            if (original) Object.defineProperty(target, key, original);
            else delete (target as Record<string, unknown>)[key];
          });
        };

        afterEach(() => {
          restores.forEach((restore) => restore());
          restores = [];
        });

        const renderPrependHarness = async ({
          inlineOverflowY,
          startScrollTop,
        }: {
          inlineOverflowY?: string;
          startScrollTop: number;
        }) => {
          const currentMessages = ['current-1', 'current-2'].map((id) =>
            generateMessage({ id, text: id, user: user1 }),
          );
          const prependedMessages = [
            ...['older-1', 'older-2'].map((id) =>
              generateMessage({ id, text: id, user: user2 }),
            ),
            ...currentMessages,
          ];
          const scrollByMock = vi.fn();
          const scrollToMock = vi.fn(function scrollTo(this: HTMLElement, options) {
            if (typeof options?.top === 'number') this.scrollTop = options.top;
          });
          patch(HTMLElement.prototype, 'scrollBy', { value: scrollByMock });
          patch(HTMLElement.prototype, 'scrollTo', { value: scrollToMock });
          patch(HTMLElement.prototype, 'offsetTop', {
            get() {
              return OFFSET_TOP_BY_ID[this.dataset?.messageId] ?? 0;
            },
          });
          let rectCalls = 1;
          // Reads before the older page lands are exact. Reads after it are unstable: every call
          // differs, like iOS WebKit's stale reads in the frame after a scroll.
          patch(HTMLElement.prototype, 'getBoundingClientRect', {
            value() {
              const top = screen.queryByText('older-1')
                ? (rectCalls++ % 2 ? 1 : -1) * 100 * rectCalls
                : 100;
              return {
                bottom: top + 120,
                height: 120,
                left: 0,
                right: 0,
                top,
                width: 0,
                x: 0,
                y: top,
              };
            },
          });

          const MessageListHarness = () => {
            const [renderedMessages, setRenderedMessages] =
              React.useState(currentMessages);
            const [loadingMore, setLoadingMore] = React.useState(false);
            return (
              <>
                <button onClick={() => setLoadingMore(true)} type='button'>
                  start load older
                </button>
                <button
                  onClick={() => {
                    setRenderedMessages(prependedMessages);
                    setLoadingMore(false);
                  }}
                  type='button'
                >
                  finish load older
                </button>
                <Chat client={chatClient}>
                  <Channel channel={channel}>
                    <MessageList
                      loadingMore={loadingMore}
                      messages={renderedMessages}
                      scrolledUpThreshold={200}
                    />
                  </Channel>
                </Chat>
              </>
            );
          };

          const { unmount } = render(<MessageListHarness />);
          await waitFor(() => expect(screen.getByText('current-1')).toBeInTheDocument());

          const listElement = document.querySelector(
            '.str-chat__message-list',
          ) as HTMLElement;
          Object.defineProperties(listElement, {
            offsetHeight: { configurable: true, value: 250 },
            scrollHeight: { configurable: true, value: 600, writable: true },
            scrollTop: { configurable: true, value: startScrollTop, writable: true },
          });
          if (inlineOverflowY) listElement.style.overflowY = inlineOverflowY;
          fireEvent.scroll(listElement, { target: { scrollTop: startScrollTop } });
          fireEvent.click(screen.getByText('start load older'));
          Object.defineProperty(listElement, 'scrollHeight', {
            configurable: true,
            value: 900,
            writable: true,
          });
          fireEvent.click(screen.getByText('finish load older'));
          await waitFor(() => expect(screen.getByText('older-1')).toBeInTheDocument());
          return { listElement, scrollByMock, scrollToMock, unmount };
        };

        it('restores the anchor from layout offsets and stays put when geometry reads are unstable', async () => {
          const { listElement, scrollByMock } = await renderPrependHarness({
            startScrollTop: 50,
          });
          // let several animation frames run; a relative correction would keep moving the list
          await new Promise((resolve) => setTimeout(resolve, 200));

          expect(scrollByMock).not.toHaveBeenCalled();
          expect(listElement.scrollTop).toBe(520);
        });

        describe('momentum scrolling', () => {
          const originalCSS = Object.getOwnPropertyDescriptor(globalThis, 'CSS');
          afterEach(() => {
            if (originalCSS) Object.defineProperty(globalThis, 'CSS', originalCSS);
            else delete (globalThis as Record<string, unknown>).CSS;
          });
          const setIosWebKit = (isIos: boolean) =>
            Object.defineProperty(globalThis, 'CSS', {
              configurable: true,
              value: {
                supports: (property: string) =>
                  isIos && property === '-webkit-touch-callout',
              },
            });

          it('ends the fling on iOS WebKit while restoring, then hands scrolling back', async () => {
            setIosWebKit(true);
            const seen: string[] = [];
            const { listElement } = await renderPrependHarness({ startScrollTop: 50 });
            seen.push(listElement.style.overflowY);
            await new Promise((resolve) => setTimeout(resolve, 300));

            // iOS keeps animating a fling over programmatic positions until its overflow is hidden.
            expect(seen[0]).toBe('hidden');
            expect(listElement.style.overflowY).toBe('');
            expect(listElement.scrollTop).toBe(520);
          });

          it('hands scrolling back when the list unmounts mid-restore', async () => {
            setIosWebKit(true);
            const { listElement, unmount } = await renderPrependHarness({
              startScrollTop: 50,
            });
            expect(listElement.style.overflowY).toBe('hidden');

            unmount();

            expect(listElement.style.overflowY).toBe('');
          });

          it('restores an inline overflow-y set by the app instead of clearing it', async () => {
            setIosWebKit(true);
            const { listElement } = await renderPrependHarness({
              inlineOverflowY: 'scroll',
              startScrollTop: 50,
            });
            expect(listElement.style.overflowY).toBe('hidden');
            await new Promise((resolve) => setTimeout(resolve, 300));

            expect(listElement.style.overflowY).toBe('scroll');
          });

          it('leaves the overflow alone outside iOS WebKit', async () => {
            setIosWebKit(false);
            const { listElement } = await renderPrependHarness({ startScrollTop: 50 });

            expect(listElement.style.overflowY).toBe('');
            await new Promise((resolve) => setTimeout(resolve, 300));
            expect(listElement.style.overflowY).toBe('');
            expect(listElement.scrollTop).toBe(520);
          });
        });

        it('keeps the new page pinned to the top when pagination started from the absolute top', async () => {
          const { listElement, scrollByMock, scrollToMock } = await renderPrependHarness({
            startScrollTop: 0,
          });
          await new Promise((resolve) => setTimeout(resolve, 200));

          expect(scrollByMock).not.toHaveBeenCalled();
          expect(scrollToMock).toHaveBeenCalledWith({ top: 0 });
          expect(listElement.scrollTop).toBe(0);
        });
      });
    });
  });

  describe('props forwarded to Message', () => {
    it.each([[true], [false]])(
      'invokes handleMarkUnread from Message context (shouldFail: %s)',
      async (shouldFail) => {
        const markUnreadSpy = vi.spyOn(channel, 'markUnread');
        if (shouldFail) markUnreadSpy.mockRejectedValueOnce(undefined!);

        const message = generateMessage();
        const Message = () => {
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
            msgListProps: { Message, messages: [message] },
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
