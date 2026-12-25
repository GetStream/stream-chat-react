import type React from 'react';
import { fromPartial } from '@total-typescript/shoehorn';
import type {
  Channel,
  ChannelStateData,
  LocalMessage,
  StreamChat,
  UserResponse,
} from 'stream-chat';
import { act, render, type RenderResult, screen, waitFor } from '@testing-library/react';

import { ChannelAvatar } from '../../Avatar';
import { ChannelListItem } from '../ChannelListItem';
import type { ChannelListItemProps, ChannelListItemUIProps } from '../ChannelListItem';
import { ChannelListItemUI as DefaultChannelListItemUI } from '../ChannelListItemUI';
import type { SummarizedMessagePreviewProps } from '../../SummarizedMessagePreview';
import { Chat } from '../../Chat';

import { ChatContext } from '../../../context/ChatContext';
import type { ChatContextValue } from '../../../context/ChatContext';
import { ComponentProvider, WithComponents } from '../../../context';
import type { ComponentContextValue } from '../../../context';
import { TranslationProvider } from '../../../context/TranslationContext';
import type { GenerateChannelOptions } from '../../../mock-builders/generator/channel';

import {
  dispatchChannelTruncatedEvent,
  dispatchMessageDeletedEvent,
  dispatchMessageNewEvent,
  dispatchMessageReadEvent,
  dispatchMessageUpdatedEvent,
  dispatchNotificationMarkRead,
  dispatchNotificationMarkUnread,
  dispatchUserMessagesDeletedEvent,
  dispatchUserUpdatedEvent,
  generateChannel,
  generateMember,
  generateMessage,
  generateUser,
  getRandomInt,
  getTestClientWithUser,
  queryChannelsApi,
  useMockedApis,
} from 'mock-builders';
import {
  initClientWithChannels,
  mockComponentContext,
  mockTranslationContextValue,
} from '../../../mock-builders';
import { convertDateToTimestamp } from '../../../mock-builders';

const EMPTY_CHANNEL_PREVIEW_TEXT = 'Empty channel';
const AVATAR_IMG_TEST_ID = 'avatar-img';

const PreviewUIComponent = (props: ChannelListItemUIProps) => (
  <>
    <div data-testid='channel-id'>{props.channel.id}</div>
    <div data-testid='unread-count'>{props.unread}</div>
    <div data-testid='last-event-message'>
      {props.previewedMessage ? props.previewedMessage.text : EMPTY_CHANNEL_PREVIEW_TEXT}
    </div>
    <div data-testid='pinned'>{String(!!props.pinned)}</div>
    <div data-testid='soft-unread'>{String(props.softUnread)}</div>
  </>
);
// The badge reads `read[ownUserId].unread_messages`, which `countUnread()` returns, so tests seed
// that slice instead of stubbing the method.
const seedUnreadCount = (
  channel: Channel,
  unread_messages: number,
  forUser: { id: string } = user,
) => {
  const { read } = channel.state.getLatestValue();
  channel.state.partialNext({
    read: {
      ...read,
      [forUser.id]: { ...read[forUser.id], unread_messages, user: forUser },
    },
  });
};

// The dot reads `read[ownUserId].soft_unread`, which `channel.state.softUnread` returns.
const seedSoftUnread = (
  channel: Channel,
  soft_unread: boolean,
  forUser: { id: string } = user,
) => {
  const { read } = channel.state.getLatestValue();
  channel.state.partialNext({
    read: {
      ...read,
      [forUser.id]: fromPartial<ChannelStateData['read'][string]>({
        ...read[forUser.id],
        soft_unread,
        user: fromPartial<UserResponse>(forUser),
      }),
    },
  });
};

const expectSoftUnreadToBe = async (
  getByTestId: (id: string) => HTMLElement,
  expectedValue: boolean,
) => {
  await waitFor(() => {
    expect(getByTestId('soft-unread')).toHaveTextContent(
      new RegExp(`^${expectedValue}$`),
    );
  });
};

const expectUnreadCountToBe = async (
  getByTestId: (id: string) => HTMLElement,
  expectedValue: string | number,
) => {
  await waitFor(() => {
    expect(getByTestId('unread-count')).toHaveTextContent(
      new RegExp(`^${expectedValue}$`),
    );
  });
};
const expectLastEventMessageToBe = async (
  getByTestId: (id: string) => HTMLElement,
  expectedValue: string | number,
) => {
  await waitFor(() => {
    expect(getByTestId('last-event-message')).toHaveTextContent(String(expectedValue));
  });
};

const user = { id: 'uthred' };
const otherUser = { id: 'other-user' };

describe('ChannelPreview', () => {
  let client: StreamChat;
  // Channel instances have methods mocked with incompatible return types in tests
  let c0: Channel;
  let c1: Channel;
  const renderComponent = (
    props: ChannelListItemProps,
    renderer: (ui: React.ReactNode) => ReturnType<typeof render>,
    {
      ChannelListItemUI = PreviewUIComponent as React.ComponentType<ChannelListItemUIProps>,
      ...componentOverrides
    }: Partial<ComponentContextValue> = {},
  ) =>
    renderer(
      <ChatContext.Provider
        value={fromPartial<ChatContextValue>({
          client,
        })}
      >
        <TranslationProvider value={mockTranslationContextValue()}>
          <ComponentProvider
            value={mockComponentContext({ ChannelListItemUI, ...componentOverrides })}
          >
            <ChannelListItem {...props} />
          </ComponentProvider>
        </TranslationProvider>
      </ChatContext.Provider>,
    );

  beforeEach(async () => {
    client = await getTestClientWithUser(user);
    // Distinct, increasing created_at so "newest" is unambiguous: the message paginator orders by
    // created_at (with an ID tiebreaker), so identical timestamps would make its head diverge from
    // the mocked response's array order.
    const genMessages = () =>
      Array.from({ length: 5 }, (_, i) =>
        generateMessage({
          created_at: convertDateToTimestamp(
            new Date(Date.UTC(2020, 0, 1, 0, 0, i)).toISOString(),
          ),
        }),
      );
    useMockedApis(client, [
      queryChannelsApi([
        generateChannel({ channel: { custom: { name: 'c0' } }, messages: genMessages() }),
        generateChannel({ channel: { custom: { name: 'c1' } }, messages: genMessages() }),
      ]),
    ]);

    // `client.queryChannels()` returns the raw API response; `queryChannelsAndHydrate()` hydrates
    // and returns `Channel[]`.
    [c0, c1] = await client.queryChannelsAndHydrate({}, {});
  });

  // The badge subscribes to the channel's read state, so it follows along without a forced update.
  it('follows the channel unread count with no forced update', async () => {
    seedUnreadCount(c0, 100);
    const { getByTestId } = renderComponent({ channel: c0 }, render);

    await expectUnreadCountToBe(getByTestId, 100);

    act(() => {
      seedUnreadCount(c0, 200);
    });

    await expectUnreadCountToBe(getByTestId, 200);
  });

  // Leading edge, so the first change shows at once and the rest of a burst coalesces into the
  // trailing call. Without the throttle the intermediate value below would reach the badge.
  it('coalesces a burst of unread changes', async () => {
    seedUnreadCount(c0, 1);
    const { getByTestId } = renderComponent({ channel: c0 }, render);
    await expectUnreadCountToBe(getByTestId, 1);

    act(() => {
      seedUnreadCount(c0, 2);
      seedUnreadCount(c0, 3);
    });

    // Still the leading value: the burst has not been flushed yet.
    expect(getByTestId('unread-count')).toHaveTextContent(/^1$/);

    await expectUnreadCountToBe(getByTestId, 3);
  });

  it('renders a custom SummarizedMessagePreview provided via the component context', async () => {
    const CustomSummarizedMessagePreview = ({
      latestMessage,
    }: SummarizedMessagePreviewProps) => (
      <div data-testid='custom-summarized-preview'>{`custom:${latestMessage?.text ?? ''}`}</div>
    );

    const { getByTestId } = renderComponent(
      {
        channel: c0,
      },
      render,
      {
        // Stub the action buttons: their default needs a DialogManager not present in this harness.
        ChannelListItemActionButtons: () => null,
        // Use the real ChannelListItemUI so it reads SummarizedMessagePreview from the context.
        ChannelListItemUI: DefaultChannelListItemUI,
        SummarizedMessagePreview: CustomSummarizedMessagePreview,
      },
    );

    await waitFor(() => {
      expect(getByTestId('custom-summarized-preview')).toHaveTextContent('custom:');
    });
  });

  it('allows to imperatively state the component represents an active channel', () => {
    const previewUITestId = 'preview-ui-test-id';
    const ChannelPreviewUI = ({ active }) => (
      <div data-isactive={active} data-testid={previewUITestId} />
    );
    const { rerender } = renderComponent(
      {
        channel: c0,
      },
      render,
      { ChannelListItemUI: ChannelPreviewUI },
    );
    const previewUI = screen.getByTestId(previewUITestId);
    expect(previewUI).toBeInTheDocument();
    expect(previewUI).toHaveAttribute('data-isactive', 'false');

    renderComponent(
      {
        active: true,
        channel: c0,
      },
      rerender,
      { ChannelListItemUI: ChannelPreviewUI },
    );
    expect(previewUI).toBeInTheDocument();
    expect(previewUI).toHaveAttribute('data-isactive', 'true');
  });

  const eventCases = [
    ['message.new', dispatchMessageNewEvent],
    ['message.updated', dispatchMessageUpdatedEvent],
    ['message.deleted', dispatchMessageDeletedEvent],
    ['message.undeleted', dispatchMessageDeletedEvent],
  ];

  describe.each(eventCases)(
    'On %s event',
    (eventType, dispatcher: (...args: any[]) => void) => {
      it('should update latest message preview', async () => {
        const newUnreadCount = getRandomInt(1, 10);
        seedUnreadCount(c0, newUnreadCount);

        const { getByTestId } = renderComponent(
          {
            channel: c0,
          },
          render,
        );

        await waitFor(() => {
          expect(getByTestId('channel-id')).toBeInTheDocument();
        });

        const message =
          eventType === 'message.new'
            ? generateMessage()
            : c0.messagePaginator.latestMessage;
        await act(async () => {
          await dispatcher(client, message, c0);
        });

        await expectLastEventMessageToBe(getByTestId, message.text);
      });

      it('should update unreadCount, in case of inactive channel', async () => {
        let newUnreadCount = getRandomInt(1, 10);
        seedUnreadCount(c0, newUnreadCount);

        const { getByTestId } = renderComponent(
          {
            channel: c0,
          },
          render,
        );

        await expectUnreadCountToBe(getByTestId, newUnreadCount);

        newUnreadCount = getRandomInt(11, 20);
        const message = generateMessage();
        act(() => {
          dispatcher(client, message, c0);
          seedUnreadCount(c0, newUnreadCount);
        });

        await expectUnreadCountToBe(getByTestId, newUnreadCount);
      });

      it("should reflect client's unreadCount in case of active channel", async () => {
        let unreadCount = 0;
        seedUnreadCount(c0, unreadCount);
        const { getByTestId } = renderComponent(
          {
            channel: c0,
          },
          render,
        );
        await expectUnreadCountToBe(getByTestId, unreadCount);

        unreadCount = 10e10;
        const message = generateMessage();
        act(() => {
          dispatcher(client, message, c0);
          seedUnreadCount(c0, unreadCount);
        });
        await expectUnreadCountToBe(getByTestId, unreadCount);
      });

      it('should set unreadCount to 0, in case of muted channel', async () => {
        // a real count, so the assertion below is about muting rather than about there being
        // nothing to show
        seedUnreadCount(c0, getRandomInt(1, 10));
        // The mute status is read off the channel's reactive `muteStatus` slice (the client keeps
        // it in sync with its own `mutedChannels`), not the imperative `channel.muteStatus()`.
        act(() =>
          c0.state.partialNext({
            muteStatus: {
              createdAt: convertDateToTimestamp(new Date()),
              expiresAt: convertDateToTimestamp(new Date()),
              muted: true,
            },
          }),
        );

        const { getByTestId } = renderComponent(
          {
            channel: c0,
          },
          render,
        );

        await expectUnreadCountToBe(getByTestId, 0);

        const message = generateMessage();
        act(() => {
          dispatcher(client, message, c0);
        });
        await expectUnreadCountToBe(getByTestId, 0);
      });
    },
  );

  it('on channel.truncated event should update latest message preview', async () => {
    const newUnreadCount = getRandomInt(1, 10);
    seedUnreadCount(c0, newUnreadCount);

    const { getByTestId } = renderComponent(
      {
        channel: c0,
      },
      render,
    );

    await waitFor(() => {
      expect(getByTestId('channel-id')).toBeInTheDocument();
    });

    await act(async () => {
      await dispatchChannelTruncatedEvent(client, c0);
    });

    await expectLastEventMessageToBe(getByTestId, EMPTY_CHANNEL_PREVIEW_TEXT);
  });

  it.each([
    ['message.updated', dispatchMessageUpdatedEvent],
    ['message.deleted', dispatchMessageDeletedEvent],
    ['message.undeleted', dispatchMessageDeletedEvent],
  ])(
    'on %s event should not update latest message preview for the non-last message',
    async (_, dispatcher) => {
      const newUnreadCount = getRandomInt(1, 10);
      seedUnreadCount(c0, newUnreadCount);

      const { getByTestId } = renderComponent(
        {
          channel: c0,
        },
        render,
      );

      await waitFor(() => {
        expect(getByTestId('channel-id')).toBeInTheDocument();
      });

      const lastMessage = c0.messagePaginator.latestMessage;
      const penultimateMessage = c0.messagePaginator.anchoredHeadItems.slice(-2)[0];
      await act(async () => {
        await dispatcher(client, penultimateMessage, c0);
      });

      await expectLastEventMessageToBe(getByTestId, lastMessage.text);
    },
  );

  describe('user.messages.deleted', () => {
    const deletedMessageText = 'Message deleted';
    const user = { id: 'banned-user' };

    it('should update latest message preview for all ChannelPreviews if global ban', async () => {
      const {
        channels: [c0, c1],
        client,
      } = await initClientWithChannels({
        channelsData: [
          generateChannel({
            messages: [
              generateMessage({
                created_at: convertDateToTimestamp('1970-01-01T00:00:00.000Z'),
                user: { id: 'other-user' },
              }),
              generateMessage({
                created_at: convertDateToTimestamp('1970-01-02T00:00:00.000Z'),
                user,
              }),
            ] as LocalMessage[],
          }),
          generateChannel({
            messages: [
              generateMessage({
                created_at: convertDateToTimestamp('1971-01-01T00:00:00.000Z'),
                user: { id: 'other-user' },
              }),
              generateMessage({
                created_at: convertDateToTimestamp('1971-01-02T00:00:00.000Z'),
                user,
              }),
            ] as LocalMessage[],
          }),
        ],
        customUser: user,
      });

      const { container } = render(
        <Chat client={client}>
          <ChannelListItem channel={c0} />
          <ChannelListItem channel={c1} />
        </Chat>,
      );

      await act(() => {
        dispatchUserMessagesDeletedEvent(
          fromPartial<Parameters<typeof dispatchUserMessagesDeletedEvent>[0]>({
            client,
            user,
          }),
        );
      });

      await waitFor(() => {
        const lastMessagePreviews = container.querySelectorAll(
          '.str-chat__summarized-message-preview__text',
        );
        expect(lastMessagePreviews.length).toBe(2);
        lastMessagePreviews.forEach((preview) => {
          expect(preview).toHaveTextContent(deletedMessageText);
        });
      });
    });

    it('should update latest message preview if the channel is the target', async () => {
      const {
        channels: [c0, c1],
        client,
      } = await initClientWithChannels({
        channelsData: [
          generateChannel({
            messages: [
              generateMessage({
                created_at: convertDateToTimestamp('1970-01-01T00:00:00.000Z'),
                user: { id: 'other-user' },
              }),
              generateMessage({
                created_at: convertDateToTimestamp('1970-01-02T00:00:00.000Z'),
                user,
              }),
            ] as LocalMessage[],
          }),
          generateChannel({
            messages: [
              generateMessage({
                created_at: convertDateToTimestamp('1971-01-01T00:00:00.000Z'),
                user: { id: 'other-user' },
              }),
              generateMessage({
                created_at: convertDateToTimestamp('1971-01-02T00:00:00.000Z'),
                user,
              }),
            ] as LocalMessage[],
          }),
        ],
        customUser: user,
      });

      const { container } = render(
        <Chat client={client}>
          <ChannelListItem channel={c0} />
          <ChannelListItem channel={c1} />
        </Chat>,
      );

      await act(() => {
        dispatchUserMessagesDeletedEvent(
          fromPartial<Parameters<typeof dispatchUserMessagesDeletedEvent>[0]>({
            channel: c0, // target
            client,
            user,
          }),
        );
      });

      await waitFor(() => {
        const lastMessagePreviews = container.querySelectorAll(
          '.str-chat__summarized-message-preview__text',
        );
        expect(lastMessagePreviews.length).toBe(2);
        expect(lastMessagePreviews[0]).toHaveTextContent(deletedMessageText);
        expect(lastMessagePreviews[1]).toHaveTextContent(
          c1.messagePaginator.latestMessage!.text,
        );
      });
    });
  });

  describe('notification.mark_read', () => {
    // Mark-all-read names no channel. The client fans the reset across its active channels, and
    // only when the event says nothing is left unread: `unread_channels > 0` means some other
    // channel still is, so zeroing every one of them would be wrong.
    it('should set unread count to 0 when everything was marked read', async () => {
      const unreadCount = getRandomInt(1, 10);
      seedUnreadCount(c0, unreadCount);
      renderComponent(
        {
          channel: c0,
        },
        render,
      );
      await expectUnreadCountToBe(screen.getByTestId, unreadCount);
      await act(() => {
        dispatchNotificationMarkRead({ client, payload: { unread_channels: 0 }, user });
      });
      await expectUnreadCountToBe(screen.getByTestId, 0);
    });

    it('should keep the unread count when another channel is still unread', async () => {
      const unreadCount = getRandomInt(1, 10);
      seedUnreadCount(c0, unreadCount);
      renderComponent(
        {
          channel: c0,
        },
        render,
      );
      await expectUnreadCountToBe(screen.getByTestId, unreadCount);
      await act(() => {
        dispatchNotificationMarkRead({ client, payload: { unread_channels: 1 }, user });
      });
      await expectUnreadCountToBe(screen.getByTestId, unreadCount);
    });

    it('should set unread count to 0 for current channel', async () => {
      const channelInPreview = c0;
      const unreadCount = getRandomInt(1, 10);
      seedUnreadCount(c0, unreadCount);
      renderComponent(
        {
          channel: channelInPreview,
        },
        render,
      );
      await expectUnreadCountToBe(screen.getByTestId, unreadCount);
      await act(() => {
        dispatchNotificationMarkRead({ channel: channelInPreview, client, user });
      });
      await expectUnreadCountToBe(screen.getByTestId, 0);
    });

    it('should be ignored if not targeted for the current channel', async () => {
      const channelInPreview = c0;
      const otherChannel = c1;
      const unreadCount = getRandomInt(1, 10);
      seedUnreadCount(c0, unreadCount);
      renderComponent(
        {
          channel: channelInPreview,
        },
        render,
      );
      await expectUnreadCountToBe(screen.getByTestId, unreadCount);
      await act(() => {
        dispatchNotificationMarkRead({ channel: otherChannel, client, user });
      });
      await expectUnreadCountToBe(screen.getByTestId, unreadCount);
    });

    it('should be ignored if originated from another user', async () => {
      const unreadCount = getRandomInt(1, 10);
      seedUnreadCount(c0, unreadCount);
      renderComponent({ channel: c0 }, render);
      await expectUnreadCountToBe(screen.getByTestId, unreadCount);

      await act(() => {
        dispatchNotificationMarkRead({ channel: c0, client, user: otherUser });
      });

      await expectUnreadCountToBe(screen.getByTestId, unreadCount);
    });

    it('should be ignored if only a thread was marked read', async () => {
      const unreadCount = getRandomInt(1, 10);
      seedUnreadCount(c0, unreadCount);
      renderComponent({ channel: c0 }, render);
      await expectUnreadCountToBe(screen.getByTestId, unreadCount);

      await act(() => {
        dispatchNotificationMarkRead({
          channel: c0,
          client,
          payload: { thread_id: 'thread-id' },
          user,
        });
      });

      await expectUnreadCountToBe(screen.getByTestId, unreadCount);
    });
  });

  // Marking a channel read emits two independent events for the reading user: `message.read`
  // (channel-scoped) and `notification.mark_read` (personal). Only the former resets
  // `channel.state.unreadCount`, so the badge has to reach 0 whichever arrives first.
  describe('marking a channel read with another channel still unread', () => {
    const renderUnreadChannelPreview = async () => {
      seedUnreadCount(c0, 5);
      renderComponent({ channel: c0 }, render);
      await expectUnreadCountToBe(screen.getByTestId, 5);
    };

    // `unread_channels > 0` stops the client from zeroing every channel it holds, which would mask
    // the problem
    const markRead = () =>
      dispatchNotificationMarkRead({
        channel: c0,
        client,
        payload: { unread_channels: 1 },
        user,
      });

    it('clears the badge when message.read arrives first', async () => {
      await renderUnreadChannelPreview();

      await act(() => {
        dispatchMessageReadEvent(client, user, c0);
      });
      await act(() => {
        markRead();
      });

      await expectUnreadCountToBe(screen.getByTestId, 0);
    });

    it('clears the badge when notification.mark_read arrives first', async () => {
      await renderUnreadChannelPreview();

      await act(() => {
        markRead();
      });
      await act(() => {
        dispatchMessageReadEvent(client, user, c0);
      });

      await expectUnreadCountToBe(screen.getByTestId, 0);
    });

    it('clears the badge on message.read alone', async () => {
      await renderUnreadChannelPreview();

      await act(() => {
        dispatchMessageReadEvent(client, user, c0);
      });

      await expectUnreadCountToBe(screen.getByTestId, 0);
    });

    it('ignores message.read from another user', async () => {
      await renderUnreadChannelPreview();

      await act(() => {
        dispatchMessageReadEvent(client, otherUser, c0);
      });

      await expectUnreadCountToBe(screen.getByTestId, 5);
    });

    // `markReadLocally()` stands in for a server read on a channel with read events disabled.
    it('clears the badge on a local read', async () => {
      await renderUnreadChannelPreview();

      await act(() => {
        c0.markReadLocally();
      });

      await expectUnreadCountToBe(screen.getByTestId, 0);
    });
  });

  describe('notification.mark_unread', () => {
    it('should be ignored if not originated from the current user', async () => {
      const unreadCount = 0;
      const channelInPreview = c0;
      seedUnreadCount(channelInPreview, unreadCount);
      renderComponent(
        {
          channel: channelInPreview,
        },
        render,
      );
      await expectUnreadCountToBe(screen.getByTestId, unreadCount);
      await act(() => {
        dispatchNotificationMarkUnread({
          channel: channelInPreview,
          client,
          payload: { unread_channels: 2, unread_messages: 5 },
          user: otherUser,
        });
      });
      await expectUnreadCountToBe(screen.getByTestId, unreadCount);
    });

    it('should be ignored if not targeted for the current channel', async () => {
      const unreadCount = 0;
      const channelInPreview = c0;
      const otherChannel = c1;
      seedUnreadCount(channelInPreview, unreadCount);
      renderComponent(
        {
          channel: channelInPreview,
        },
        render,
      );
      await expectUnreadCountToBe(screen.getByTestId, unreadCount);
      await act(() => {
        dispatchNotificationMarkUnread({
          channel: otherChannel,
          client,
          payload: { unread_channels: 2, unread_messages: 5 },
          user,
        });
      });
      await expectUnreadCountToBe(screen.getByTestId, unreadCount);
    });

    it("should set unread count from the channel's read state", async () => {
      const unreadCount = 0;
      const channelInPreview = c0;
      // `countUnread()` is not stubbed: the event updates `channel.state.unreadCount`, and this
      // test asserts reading it back.
      renderComponent(
        {
          channel: channelInPreview,
        },
        render,
      );
      await expectUnreadCountToBe(screen.getByTestId, unreadCount);

      const eventPayload = { unread_channels: 2, unread_messages: 5 };
      await act(() => {
        dispatchNotificationMarkUnread({
          channel: channelInPreview,
          client,
          payload: { unread_channels: 2, unread_messages: 5 },
          user,
        });
      });
      await expectUnreadCountToBe(screen.getByTestId, eventPayload.unread_messages);
    });
  });

  describe('softUnread', () => {
    it('passes the flag on the first render', () => {
      seedUnreadCount(c0, 0);
      seedSoftUnread(c0, true);
      const { getByTestId } = renderComponent({ channel: c0 }, render);

      expect(getByTestId('soft-unread')).toHaveTextContent(/^true$/);
    });

    it('passes false on a channel without the flag', () => {
      const { getByTestId } = renderComponent({ channel: c0 }, render);

      expect(getByTestId('soft-unread')).toHaveTextContent(/^false$/);
    });

    it('follows the flag with no forced update', async () => {
      seedUnreadCount(c0, 0);
      const { getByTestId } = renderComponent({ channel: c0 }, render);
      await expectSoftUnreadToBe(getByTestId, false);

      act(() => {
        seedSoftUnread(c0, true);
      });
      await expectSoftUnreadToBe(getByTestId, true);

      act(() => {
        seedSoftUnread(c0, false);
      });
      await expectSoftUnreadToBe(getByTestId, false);
    });

    it("ignores the flag on another user's read row", async () => {
      seedUnreadCount(c0, 0);
      const { getByTestId } = renderComponent({ channel: c0 }, render);

      act(() => {
        seedSoftUnread(c0, true, otherUser);
      });

      // Flushes the throttle's trailing call before asserting nothing moved.
      await new Promise((resolve) => setTimeout(resolve, 450));
      expect(getByTestId('soft-unread')).toHaveTextContent(/^false$/);
    });

    it('takes the flag from a mark unread without a message', async () => {
      seedUnreadCount(c0, 0);
      const { getByTestId } = renderComponent({ channel: c0 }, render);
      await expectSoftUnreadToBe(getByTestId, false);

      await act(() => {
        dispatchNotificationMarkUnread({
          channel: c0,
          client,
          payload: {
            first_unread_message_id: undefined,
            soft_unread: true,
            unread_channels: 1,
            unread_messages: 0,
          },
          user: fromPartial<UserResponse>(user),
        });
      });

      await expectSoftUnreadToBe(getByTestId, true);
      await expectUnreadCountToBe(getByTestId, 0);
    });

    it('clears the flag when the channel is marked read', async () => {
      seedUnreadCount(c0, 0);
      seedSoftUnread(c0, true);
      const { getByTestId } = renderComponent({ channel: c0 }, render);
      await expectSoftUnreadToBe(getByTestId, true);

      await act(() => {
        dispatchNotificationMarkRead({
          channel: c0,
          client,
          user: fromPartial<UserResponse>(user),
        });
      });

      await expectSoftUnreadToBe(getByTestId, false);
    });

    it('passes false while the channel is muted, and the flag again once unmuted', async () => {
      seedUnreadCount(c0, 0);
      seedSoftUnread(c0, true);
      act(() =>
        c0.state.partialNext({
          muteStatus: {
            createdAt: convertDateToTimestamp(new Date()),
            expiresAt: null,
            muted: true,
          },
        }),
      );
      const { getByTestId } = renderComponent({ channel: c0 }, render);
      await expectSoftUnreadToBe(getByTestId, false);

      act(() =>
        c0.state.partialNext({
          muteStatus: { createdAt: null, expiresAt: null, muted: false },
        }),
      );
      await expectSoftUnreadToBe(getByTestId, true);
    });

    it('draws the dot in the default row, never next to a count', async () => {
      seedUnreadCount(c0, 0);
      seedSoftUnread(c0, true);
      const { container, getByTestId } = render(
        <Chat client={client}>
          <ChannelListItem channel={c0} />
        </Chat>,
      );
      const dot = () =>
        container.querySelector('.str-chat__channel-list-item__soft-unread-dot');

      expect(dot()).toBeInTheDocument();
      expect(
        getByTestId('channel-list-item-button').getAttribute('aria-label'),
      ).toContain('Marked as unread');

      act(() => {
        seedUnreadCount(c0, 2);
      });

      await waitFor(() => {
        expect(getByTestId('unread-badge')).toHaveTextContent('2');
      });
      expect(dot()).not.toBeInTheDocument();
    });
  });

  describe('pinned', () => {
    it('should pass pinned=false when membership has no pinned_at', async () => {
      renderComponent(
        {
          channel: c0,
        },
        render,
      );
      await waitFor(() => {
        expect(screen.getByTestId('pinned')).toHaveTextContent('false');
      });
    });

    it('should pass pinned=true when membership has pinned_at', async () => {
      c0.state.membership = fromPartial({
        ...c0.state.membership,
        pinned_at: convertDateToTimestamp('2024-01-01T00:00:00Z'),
      });

      renderComponent(
        {
          channel: c0,
        },
        render,
      );
      await waitFor(() => {
        expect(screen.getByTestId('pinned')).toHaveTextContent('true');
      });
    });
  });

  describe('user.updated', () => {
    const renderComponent = async ({
      channel,
      client,
      componentOverrides,
    }: {
      channel?: Channel;
      client?: StreamChat;
      componentOverrides?: Partial<ComponentContextValue>;
    } = {}) => {
      let result: RenderResult;
      await act(() => {
        result = render(
          <Chat client={client}>
            <WithComponents overrides={componentOverrides}>
              <ChannelListItem channel={channel} />
            </WithComponents>
          </Chat>,
        );
      });

      return result;
    };
    const getChannelState = (
      memberCount: number,
      channelData?: GenerateChannelOptions,
    ) => {
      const users = Array.from({ length: memberCount }, generateUser);
      const members = users.map((user) => generateMember({ user }));
      return generateChannel({
        members,
        messages: users.map((user) => generateMessage({ user })),
        ...channelData,
      });
    };

    const channelState = getChannelState(2);

    const MockAvatar = ({
      imageUrl,
      userName,
    }: {
      imageUrl?: string;
      userName?: string;
    }) => (
      <>
        <div className='avatar-name'>{userName}</div>
        <div className='avatar-image'>{imageUrl}</div>
      </>
    );

    const componentOverrides = {
      Avatar: MockAvatar,
    };

    it("should update the direct messaging channel's preview if other user's name has changed", async () => {
      const ownUser = channelState.members[0].user;
      const otherUser = channelState.members[1].user;
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelState],
        customUser: ownUser,
      });
      const updatedAttribute = { name: 'new-name' };
      await renderComponent({ channel, client });

      await waitFor(() => {
        expect(screen.queryByText(updatedAttribute.name)).not.toBeInTheDocument();
        expect(screen.getByText(otherUser.name)).toBeInTheDocument();
      });
      act(() => {
        dispatchUserUpdatedEvent(client, { ...otherUser, ...updatedAttribute });
      });
      await waitFor(() => {
        expect(screen.queryAllByText(updatedAttribute.name).length).toBeGreaterThan(0);
        expect(screen.queryByText(otherUser.name)).not.toBeInTheDocument();
      });
    });

    it("should update the direct messaging channel's preview if other user's image has changed", async () => {
      const ownUser = channelState.members[0].user;
      const otherUser = channelState.members[1].user;
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelState],
        customUser: ownUser,
      });
      const updatedAttribute = { image: 'new-image' };
      await renderComponent({ channel, client, componentOverrides });

      await waitFor(() =>
        expect(screen.queryByText(updatedAttribute.image)).not.toBeInTheDocument(),
      );
      act(() => {
        dispatchUserUpdatedEvent(client, { ...otherUser, ...updatedAttribute });
      });
      await waitFor(() =>
        expect(screen.queryAllByText(updatedAttribute.image).length).toBeGreaterThan(0),
      );
    });

    it("should not update the direct messaging channel's preview if other user attribute than name or image has changed", async () => {
      const ownUser = channelState.members[0].user;
      const otherUser = channelState.members[1].user;
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelState],
        customUser: ownUser,
      });
      const updatedAttribute = { custom: 'new-custom' };
      await renderComponent({ channel, client, componentOverrides });

      await waitFor(() =>
        expect(screen.queryByText(updatedAttribute.custom)).not.toBeInTheDocument(),
      );
      act(() => {
        dispatchUserUpdatedEvent(
          client,
          fromPartial<UserResponse>({ ...otherUser, ...updatedAttribute }),
        );
      });
      await waitFor(() =>
        expect(screen.queryByText(updatedAttribute.custom)).not.toBeInTheDocument(),
      );
    });

    describe('group channel', () => {
      const componentOverrides = {
        Avatar: ChannelAvatar,
      };
      const channelName = 'channel-name';
      const channelState = getChannelState(3, {
        channel: { custom: { name: channelName } },
      });

      it('renders 2 avatars and overflow badge in channel avatar for 5-member channel', async () => {
        const channelState = getChannelState(5);
        const ownUser = channelState.members[0].user;
        const {
          channels: [channel],
          client,
        } = await initClientWithChannels({
          channelsData: [channelState],
          customUser: ownUser,
        });
        await renderComponent({ channel, client, componentOverrides });
        await waitFor(() => {
          const avatarImages = screen.getAllByTestId(AVATAR_IMG_TEST_ID);
          // With more than 4 members (5 here), `GroupAvatar` shows 2 avatars and a "+N" badge.
          expect(avatarImages).toHaveLength(2);
          avatarImages.forEach((img, i) => {
            expect(img).toHaveAttribute('src', channelState.members[i].user.image);
          });
        });
      });

      it.each([
        ['own user', channelState.members[0].user],
        ['other user', channelState.members[2].user],
      ])(
        "should not update the direct messaging channel's preview title if %s's name has changed",
        async (_, user) => {
          const {
            channels: [channel],
            client,
          } = await initClientWithChannels({ channelsData: [channelState] });
          const updatedAttribute = { name: 'new-name' };
          await renderComponent({ channel, client, componentOverrides });

          await waitFor(() => {
            expect(screen.queryByText(updatedAttribute.name)).not.toBeInTheDocument();
            expect(screen.getByText(channelName)).toBeInTheDocument();
          });
          act(() => {
            dispatchUserUpdatedEvent(client, { ...user, ...updatedAttribute });
          });
          await waitFor(() => {
            expect(screen.queryByText(updatedAttribute.name)).not.toBeInTheDocument();
            expect(screen.getByText(channelName)).toBeInTheDocument();
          });
        },
      );

      it("should update the direct messaging channel's preview image if own user's image has changed", async () => {
        const ownUser = channelState.members[0].user;
        const {
          channels: [channel],
          client,
        } = await initClientWithChannels({
          channelsData: [channelState],
          customUser: ownUser,
        });
        const updatedAttribute = { image: 'new-image' };
        await renderComponent({ channel, client, componentOverrides });
        await waitFor(() => {
          const avatarImages = screen.getAllByTestId(AVATAR_IMG_TEST_ID);
          expect(avatarImages).toHaveLength(3);
          expect(avatarImages[0]).toHaveAttribute('src', ownUser.image);
          expect(avatarImages[1]).toHaveAttribute(
            'src',
            channelState.members[1].user.image,
          );
          expect(avatarImages[2]).toHaveAttribute(
            'src',
            channelState.members[2].user.image,
          );
        });

        act(() => {
          dispatchUserUpdatedEvent(client, { ...ownUser, ...updatedAttribute });
        });

        await waitFor(() => {
          const avatarImages = screen.getAllByTestId(AVATAR_IMG_TEST_ID);
          expect(avatarImages[0]).toHaveAttribute('src', updatedAttribute.image);
          expect(avatarImages[1]).toHaveAttribute(
            'src',
            channelState.members[1].user.image,
          );
          expect(avatarImages[2]).toHaveAttribute(
            'src',
            channelState.members[2].user.image,
          );
        });
      });

      it("should update the direct messaging channel's preview image if other user's image has changed", async () => {
        const ownUser = channelState.members[0].user;
        const otherUser = channelState.members[2].user;
        const {
          channels: [channel],
          client,
        } = await initClientWithChannels({
          channelsData: [channelState],
          customUser: ownUser,
        });
        const updatedAttribute = { image: 'new-image' };
        await renderComponent({ channel, client, componentOverrides });
        await waitFor(() => {
          const avatarImages = screen.getAllByTestId(AVATAR_IMG_TEST_ID);
          expect(avatarImages).toHaveLength(3);
          expect(avatarImages[0]).toHaveAttribute('src', ownUser.image);
          expect(avatarImages[1]).toHaveAttribute(
            'src',
            channelState.members[1].user.image,
          );
          expect(avatarImages[2]).toHaveAttribute(
            'src',
            channelState.members[2].user.image,
          );
        });

        act(() => {
          dispatchUserUpdatedEvent(client, { ...otherUser, ...updatedAttribute });
        });

        await waitFor(() => {
          const avatarImages = screen.getAllByTestId(AVATAR_IMG_TEST_ID);
          expect(avatarImages[0]).toHaveAttribute('src', ownUser.image);
          expect(avatarImages[1]).toHaveAttribute(
            'src',
            channelState.members[1].user.image,
          );
          expect(avatarImages[2]).toHaveAttribute('src', updatedAttribute.image);
        });
      });

      it("should not update the direct messaging channel's preview if other user's attribute than name or image has changed", async () => {
        const ownUser = channelState.members[0].user;
        const otherUser = channelState.members[2].user;
        const {
          channels: [channel],
          client,
        } = await initClientWithChannels({
          channelsData: [channelState],
          customUser: ownUser,
        });
        const updatedAttribute = { custom: 'new-custom' };
        await renderComponent({ channel, client, componentOverrides });

        await waitFor(() => {
          expect(screen.queryByText(updatedAttribute.custom)).not.toBeInTheDocument();
          expect(screen.getByText(channelName)).toBeInTheDocument();
          const avatarImages = screen.getAllByTestId(AVATAR_IMG_TEST_ID);
          avatarImages.forEach((img, i) => {
            expect(img).toHaveAttribute('src', channelState.members[i].user.image);
          });
        });

        act(() => {
          dispatchUserUpdatedEvent(
            client,
            fromPartial<UserResponse>({ ...otherUser, ...updatedAttribute }),
          );
        });

        await waitFor(() => {
          expect(screen.queryByText(updatedAttribute.custom)).not.toBeInTheDocument();
          expect(screen.getByText(channelName)).toBeInTheDocument();
          const avatarImages = screen.getAllByTestId(AVATAR_IMG_TEST_ID);
          avatarImages.forEach((img, i) => {
            expect(img).toHaveAttribute('src', channelState.members[i].user.image);
          });
        });
      });

      it("should not update the direct messaging channel's preview if own user's attribute than name or image has changed", async () => {
        const ownUser = channelState.members[0].user;
        const {
          channels: [channel],
          client,
        } = await initClientWithChannels({
          channelsData: [channelState],
          customUser: ownUser,
        });
        const updatedAttribute = { custom: 'new-custom' };
        await renderComponent({ channel, client, componentOverrides });

        await waitFor(() => {
          expect(screen.queryByText(updatedAttribute.custom)).not.toBeInTheDocument();
          expect(screen.getByText(channelName)).toBeInTheDocument();
          const avatarImages = screen.getAllByTestId(AVATAR_IMG_TEST_ID);
          avatarImages.forEach((img, i) => {
            expect(img).toHaveAttribute('src', channelState.members[i].user.image);
          });
        });

        act(() => {
          dispatchUserUpdatedEvent(
            client,
            fromPartial<UserResponse>({ ...ownUser, ...updatedAttribute }),
          );
        });

        await waitFor(() => {
          expect(screen.queryByText(updatedAttribute.custom)).not.toBeInTheDocument();
          expect(screen.getByText(channelName)).toBeInTheDocument();
          const avatarImages = screen.getAllByTestId(AVATAR_IMG_TEST_ID);
          avatarImages.forEach((img, i) => {
            expect(img).toHaveAttribute('src', channelState.members[i].user.image);
          });
        });
      });
    });
  });
});
