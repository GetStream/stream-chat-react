import React from 'react';
import { renderHook } from '@testing-library/react';
import type { Channel, ChannelResponse, StreamChat } from 'stream-chat';
import { useMarkRead } from '../useMarkRead';
import { Chat } from '../../../../components/Chat';
import { Channel as ChannelComponent } from '../../../../components/Channel';
import {
  dispatchMessageNewEvent,
  dispatchNotificationMarkRead,
  dispatchNotificationMarkUnread,
  generateChannel,
  generateMessage,
  generateUser,
  initClientWithChannels,
} from '../../../../mock-builders';
import { act } from 'react';
import { convertDateToTimestamp } from '../../../../mock-builders';

// Marking read goes through `client.messageDeliveryReporter.throttledMarkRead`, so assertions spy
// on that. "Was marked unread" is seeded with `channel.messagePaginator.setUnreadSnapshot`.

const visibilityChangeScenario = 'visibilitychange event';

const render = async ({
  channel,
  client,
  params,
  wasMarkedUnread = false,
}: {
  channel: Channel;
  client: StreamChat;
  params: Parameters<typeof useMarkRead>[0];
  wasMarkedUnread?: boolean;
}) => {
  if (wasMarkedUnread) {
    channel.messagePaginator.setUnreadSnapshot({
      firstUnreadMessageId: 'unread-message-id',
    });
  }
  const markRead = vi
    .spyOn(client.messageDeliveryReporter, 'throttledMarkRead')
    .mockImplementation(() => undefined);
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <Chat client={client}>
      <ChannelComponent channel={channel}>{children}</ChannelComponent>
    </Chat>
  );
  // eslint-disable-next-line require-await
  await act(async () => {
    renderHook(() => useMarkRead(params), { wrapper });
  });
  return { markRead };
};

const unreadLastMessageChannelData = () => {
  const user = generateUser();
  const messages = [
    generateMessage({ created_at: convertDateToTimestamp(new Date(1)) }),
    generateMessage({ created_at: convertDateToTimestamp(new Date(2)) }),
  ];
  return {
    messages,
    read: [
      {
        last_read: convertDateToTimestamp(new Date(1).toISOString()),
        last_read_message_id: messages[0].id,
        unread_messages: 1,
        user,
      },
    ],
  };
};

const readLastMessageChannelData = () => {
  const user = generateUser();
  const messages = [
    generateMessage({ created_at: convertDateToTimestamp(new Date(1)) }),
    generateMessage({ created_at: convertDateToTimestamp(new Date(2)) }),
  ];
  return {
    channel: { config: { read_events: true } },
    messages,
    read: [
      {
        last_read: convertDateToTimestamp(new Date(2).toISOString()),
        last_read_message_id: messages[1].id,
        unread_messages: 0,
        user,
      },
    ],
  };
};

const emptyChannelData = () => {
  const user = generateUser();
  return {
    messages: [],
    read: [
      {
        last_read: undefined,
        last_read_message_id: undefined,
        unread_messages: 0,
        user,
      },
    ],
  };
};

describe('useMarkRead', () => {
  const shouldMarkReadParams = {
    isMessageListScrolledToBottom: true,
    messageListIsThread: false,
  };

  beforeEach(vi.clearAllMocks);
  afterEach(vi.restoreAllMocks);

  describe.each([[visibilityChangeScenario], ['render']])('on %s', (scenario) => {
    it('should mark channel read from non-thread message list scrolled to the bottom not previously marked unread with unread messages', async () => {
      const channelData = unreadLastMessageChannelData();
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelData],
        customUser: channelData.read[0].user,
      });

      const { markRead } = await render({
        channel,
        client,
        params: shouldMarkReadParams,
      });
      if (scenario === visibilityChangeScenario) {
        await act(() => {
          document.dispatchEvent(new Event('visibilitychange'));
        });
        expect(markRead).toHaveBeenCalledTimes(2);
      } else {
        expect(markRead).toHaveBeenCalledTimes(1);
      }
    });

    it('should not mark channel read from non-thread message list scrolled to the bottom previously marked unread with unread messages', async () => {
      const channelData = unreadLastMessageChannelData();
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelData],
        customUser: channelData.read[0].user,
      });

      const { markRead } = await render({
        channel,
        client,
        params: shouldMarkReadParams,
        wasMarkedUnread: true,
      });
      expect(markRead).toHaveBeenCalledTimes(0);
    });

    it('should not mark channel read from non-thread message list scrolled to the bottom not previously marked unread with 0 unread messages', async () => {
      const channelData = readLastMessageChannelData();
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelData],
        customUser: channelData.read[0].user,
      });

      const { markRead } = await render({
        channel,
        client,
        params: shouldMarkReadParams,
      });
      if (scenario === visibilityChangeScenario) {
        await act(() => {
          document.dispatchEvent(new Event('visibilitychange'));
        });
      }
      expect(markRead).toHaveBeenCalledTimes(0);
    });

    // An error message never becomes the channel's latest message (stream-chat rc.34). A system
    // message does again since then, as in v9, so it is no longer the example here.
    it('should not mark channel read when only a message that does not count as the latest one follows the last read one', async () => {
      const user = generateUser();
      const messages = [
        generateMessage({ created_at: convertDateToTimestamp(new Date(1)) }),
        generateMessage({
          created_at: convertDateToTimestamp(new Date(2)),
          type: 'error',
        }),
      ];
      const channelData = {
        channel: {
          config: { read_events: true },
        },
        messages,
        read: [
          {
            last_read: convertDateToTimestamp(new Date(1).toISOString()),
            last_read_message_id: messages[0].id,
            unread_messages: 0,
            user,
          },
        ],
      };
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({ channelsData: [channelData], customUser: user });

      const { markRead } = await render({
        channel,
        client,
        params: shouldMarkReadParams,
      });
      if (scenario === visibilityChangeScenario) {
        await act(() => {
          document.dispatchEvent(new Event('visibilitychange'));
        });
      }
      expect(markRead).toHaveBeenCalledTimes(0);
    });

    it('should not mark empty channel read', async () => {
      const channelData = emptyChannelData();
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelData],
        customUser: channelData.read[0].user,
      });

      const { markRead } = await render({
        channel,
        client,
        params: shouldMarkReadParams,
      });
      if (scenario === visibilityChangeScenario) {
        await act(() => {
          document.dispatchEvent(new Event('visibilitychange'));
        });
      }
      expect(markRead).toHaveBeenCalledTimes(0);
    });

    it('should not mark channel read from message list not scrolled to the bottom', async () => {
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels();

      const { markRead } = await render({
        channel,
        client,
        params: {
          ...shouldMarkReadParams,
          isMessageListScrolledToBottom: false,
        },
      });

      if (scenario === visibilityChangeScenario) {
        document.dispatchEvent(new Event('visibilitychange'));
      }
      expect(markRead).not.toHaveBeenCalled();
    });

    it('should not mark channel read from thread message list', async () => {
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels();

      const { markRead } = await render({
        channel,
        client,
        params: {
          ...shouldMarkReadParams,
          messageListIsThread: true,
        },
      });
      if (scenario === visibilityChangeScenario) {
        document.dispatchEvent(new Event('visibilitychange'));
      }
      expect(markRead).not.toHaveBeenCalled();
    });

    // A thresholded at-bottom flag can read true while the last message is partly clipped.
    // `isViewingLive` gates marking read and the LLC's own-unread bump, so it must stay false then.
    it('does not report viewing live while the last message is not fully shown', async () => {
      const channelData = unreadLastMessageChannelData();
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelData],
        customUser: channelData.read[0].user,
      });

      await render({
        channel,
        client,
        params: {
          ...shouldMarkReadParams,
          isAtTrueBottom: false,
        },
      });

      expect(channel.messagePaginator.isViewingLive).toBe(false);
    });

    it('reports viewing live once the last message is fully shown', async () => {
      const channelData = unreadLastMessageChannelData();
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelData],
        customUser: channelData.read[0].user,
      });

      await render({
        channel,
        client,
        params: {
          ...shouldMarkReadParams,
          isAtTrueBottom: true,
        },
      });

      expect(channel.messagePaginator.isViewingLive).toBe(true);
    });

    // Scrolling the last few pixels flips `isAtTrueBottom` but not the thresholded at-bottom flag,
    // so the catch-up must re-run the mark-read check on that change alone.
    it('marks read when the last message finally becomes fully shown', async () => {
      const channelData = unreadLastMessageChannelData();
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelData],
        customUser: channelData.read[0].user,
      });

      const markRead = vi
        .spyOn(client.messageDeliveryReporter, 'throttledMarkRead')
        .mockImplementation(() => undefined);
      const wrapper = ({ children }: React.PropsWithChildren) => (
        <Chat client={client}>
          <ChannelComponent channel={channel}>{children}</ChannelComponent>
        </Chat>
      );

      let view: ReturnType<typeof renderHook>;
      // eslint-disable-next-line require-await
      await act(async () => {
        view = renderHook(
          ({ isAtTrueBottom }: { isAtTrueBottom: boolean }) =>
            useMarkRead({ ...shouldMarkReadParams, isAtTrueBottom }),
          { initialProps: { isAtTrueBottom: false }, wrapper },
        );
      });

      expect(channel.messagePaginator.isViewingLive).toBe(false);
      const callsWhileClipped = markRead.mock.calls.length;

      // eslint-disable-next-line require-await
      await act(async () => {
        view.rerender({ isAtTrueBottom: true });
      });

      expect(channel.messagePaginator.isViewingLive).toBe(true);
      expect(markRead.mock.calls.length).toBeGreaterThan(callsWhileClipped);
    });
  });

  describe('on message.new', () => {
    it('should mark channel read from non-thread message list scrolled to the bottom not previously marked unread with unread messages', async () => {
      const channelData = unreadLastMessageChannelData();
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelData],
        customUser: channelData.read[0].user,
      });

      const { markRead } = await render({
        channel,
        client,
        params: shouldMarkReadParams,
      });

      await act(() => {
        dispatchMessageNewEvent(client, generateMessage(), channel);
      });
      expect(markRead).toHaveBeenCalledTimes(2);
    });

    it('should mark channel read for own messages when scrolled to bottom in main message list', async () => {
      const channelData = readLastMessageChannelData();
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelData],
        customUser: channelData.read[0].user,
      });

      const { markRead } = await render({
        channel,
        client,
        params: shouldMarkReadParams,
      });

      await act(() => {
        dispatchMessageNewEvent(
          client,
          generateMessage({ user: channelData.read[0].user }),
          channel,
        );
      });

      expect(markRead).toHaveBeenCalledTimes(1);
    });

    it('should mark channel read from non-thread message list scrolled to the bottom not previously marked unread with originally 0 unread messages', async () => {
      const channelData = readLastMessageChannelData();
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelData],
        customUser: channelData.read[0].user,
      });

      const { markRead } = await render({
        channel,
        client,
        params: shouldMarkReadParams,
      });

      await act(() => {
        dispatchMessageNewEvent(client, generateMessage(), channel);
      });
      expect(markRead).toHaveBeenCalledTimes(1);
    });

    it('should mark originally empty channel read', async () => {
      const channelData = emptyChannelData();
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelData],
        customUser: channelData.read[0].user,
      });

      const { markRead } = await render({
        channel,
        client,
        params: shouldMarkReadParams,
      });

      await act(() => {
        dispatchMessageNewEvent(client, generateMessage(), channel);
      });
      expect(markRead).toHaveBeenCalledTimes(1);
    });

    it('should not mark channel read from non-thread message list scrolled to the bottom previously marked unread', async () => {
      const channelData = unreadLastMessageChannelData();
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelData],
        customUser: channelData.read[0].user,
      });

      const { markRead } = await render({
        channel,
        client,
        params: shouldMarkReadParams,
        wasMarkedUnread: true,
      });

      await act(() => {
        dispatchMessageNewEvent(client, generateMessage(), channel);
      });
      expect(markRead).not.toHaveBeenCalled();
    });

    it('should not mark channel read from message list not scrolled to the bottom', async () => {
      const channelData = readLastMessageChannelData();
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelData],
        customUser: channelData.read[0].user,
      });

      const { markRead } = await render({
        channel,
        client,
        params: {
          ...shouldMarkReadParams,
          isMessageListScrolledToBottom: false,
        },
      });

      await act(() => {
        dispatchMessageNewEvent(client, generateMessage(), channel);
      });
      expect(markRead).not.toHaveBeenCalled();
    });

    it('should not mark channel read if the read events are disabled', async () => {
      const channelData = {
        ...readLastMessageChannelData(),
        channel: { config: { read_events: false } },
      };
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelData],
        customUser: channelData.read[0].user,
      });

      const { markRead } = await render({
        channel,
        client,
        params: {
          ...shouldMarkReadParams,
          isMessageListScrolledToBottom: false,
        },
      });

      await act(() => {
        dispatchMessageNewEvent(client, generateMessage(), channel);
      });
      expect(markRead).not.toHaveBeenCalled();
    });

    it('should not mark channel read from thread message list', async () => {
      const channelData = readLastMessageChannelData();
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelData],
        customUser: channelData.read[0].user,
      });

      const { markRead } = await render({
        channel,
        client,
        params: {
          ...shouldMarkReadParams,
          messageListIsThread: true,
        },
      });
      await act(() => {
        dispatchMessageNewEvent(client, generateMessage(), channel);
      });
      expect(markRead).not.toHaveBeenCalled();
    });

    it('should not mark channel read for messages incoming to other channels', async () => {
      const channelData = readLastMessageChannelData();
      const {
        channels: [activeChannel, otherChannel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelData, generateChannel()],
        customUser: channelData.read[0].user,
      });

      const { markRead } = await render({
        channel: activeChannel,
        client,
        params: shouldMarkReadParams,
      });

      await act(() => {
        dispatchMessageNewEvent(client, generateMessage(), otherChannel);
      });

      expect(markRead).not.toHaveBeenCalled();
    });

    it('should not mark channel read for thread messages', async () => {
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels();

      const { markRead } = await render({
        channel,
        client,
        params: shouldMarkReadParams,
      });

      await act(() => {
        dispatchMessageNewEvent(client, generateMessage({ parent_id: 'X' }), channel);
      });

      expect(markRead).not.toHaveBeenCalled();
    });

    it('should mark channel read for thread messages with event.show_in_channel enabled', async () => {
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels();

      const { markRead } = await render({
        channel,
        client,
        params: shouldMarkReadParams,
      });

      await act(() => {
        dispatchMessageNewEvent(
          client,
          generateMessage({ parent_id: 'X', show_in_channel: true }),
          channel,
        );
      });

      expect(markRead).toHaveBeenCalledTimes(1);
    });
  });

  // Such a channel has no server-side read state; one that counts unread locally still needs the
  // catch-up, which the LLC resets locally instead of requesting.
  describe('channel with read events disabled', () => {
    const renderWithLocalUnreadCount = async (localUnreadCountEnabled: boolean) => {
      const channelData = {
        ...unreadLastMessageChannelData(),
        channel: { config: { read_events: false } },
      };
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelData],
        customUser: channelData.read[0].user,
      });
      channel.configState.partialNext({
        readEvents: { ...channel.config.readEvents, localUnreadCountEnabled },
      });

      return render({ channel, client, params: shouldMarkReadParams });
    };

    it('marks read when the channel counts unread locally', async () => {
      const { markRead } = await renderWithLocalUnreadCount(true);

      expect(markRead).toHaveBeenCalledTimes(1);
    });

    it('does not mark read otherwise', async () => {
      const { markRead } = await renderWithLocalUnreadCount(false);

      expect(markRead).not.toHaveBeenCalled();
    });
  });

  // The server sends `mark-read` only to active members of a channel with read events on.
  describe('mark-read capability', () => {
    const renderWithOwnCapabilities = async ({
      localUnreadCountEnabled = false,
      ownCapabilities,
    }: {
      localUnreadCountEnabled?: boolean;
      ownCapabilities?: string[];
    }) => {
      const channelData = {
        ...unreadLastMessageChannelData(),
        channel: { own_capabilities: ownCapabilities },
      };
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelData],
        customUser: channelData.read[0].user,
      });
      channel.configState.partialNext({
        readEvents: { ...channel.config.readEvents, localUnreadCountEnabled },
      });

      const rendered = await render({
        channel,
        client,
        params: { ...shouldMarkReadParams, hasMoreNewer: false },
      });
      return { ...rendered, channel, client };
    };

    const setOwnCapabilities = (
      channel: Channel,
      ownCapabilities: ChannelResponse['own_capabilities'],
    ) =>
      act(() => {
        channel.data = {
          ...channel.data,
          own_capabilities: ownCapabilities,
        };
      });

    it('marks read for a member with the mark-read capability', async () => {
      const { markRead } = await renderWithOwnCapabilities({
        ownCapabilities: ['read-events', 'mark-read'],
      });

      expect(markRead).toHaveBeenCalledTimes(1);
    });

    it('marks read while the own capabilities are not loaded', async () => {
      const { markRead } = await renderWithOwnCapabilities({
        ownCapabilities: undefined,
      });

      expect(markRead).toHaveBeenCalledTimes(1);
    });

    it('does not mark read without the mark-read capability', async () => {
      const { channel, client, markRead } = await renderWithOwnCapabilities({
        ownCapabilities: ['read-events'],
      });
      expect(channel.readEventsEnabled).toBe(true);

      await act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
        dispatchMessageNewEvent(client, generateMessage(), channel);
      });

      expect(markRead).not.toHaveBeenCalled();
    });

    it('marks read without the mark-read capability when the channel counts unread locally', async () => {
      const { markRead } = await renderWithOwnCapabilities({
        localUnreadCountEnabled: true,
        ownCapabilities: ['read-events'],
      });

      expect(markRead).toHaveBeenCalledTimes(1);
    });

    it('marks read once the mark-read capability is granted', async () => {
      const { channel, markRead } = await renderWithOwnCapabilities({
        ownCapabilities: ['read-events'],
      });
      expect(markRead).not.toHaveBeenCalled();

      await setOwnCapabilities(channel, ['read-events', 'mark-read']);

      expect(markRead).toHaveBeenCalledTimes(1);
    });

    it('stops marking read once the mark-read capability is revoked', async () => {
      const { channel, client, markRead } = await renderWithOwnCapabilities({
        ownCapabilities: ['read-events', 'mark-read'],
      });
      expect(markRead).toHaveBeenCalledTimes(1);

      await setOwnCapabilities(channel, ['read-events']);
      await act(() => {
        dispatchMessageNewEvent(client, generateMessage(), channel);
      });

      expect(markRead).toHaveBeenCalledTimes(1);
    });

    it('stops marking read once the own capabilities load without mark-read', async () => {
      const { channel, client, markRead } = await renderWithOwnCapabilities({
        ownCapabilities: undefined,
      });
      expect(markRead).toHaveBeenCalledTimes(1);

      // An empty list keeps the `ownCapabilities` state as it was before the capabilities loaded.
      await setOwnCapabilities(channel, []);
      await act(() => {
        dispatchMessageNewEvent(client, generateMessage(), channel);
      });

      expect(markRead).toHaveBeenCalledTimes(1);
    });

    it('stops marking read once read events are switched off', async () => {
      const { channel, client, markRead } = await renderWithOwnCapabilities({
        ownCapabilities: ['read-events', 'mark-read'],
      });
      expect(markRead).toHaveBeenCalledTimes(1);

      await act(() => {
        channel.configState.partialNext({
          readEvents: { ...channel.config.readEvents, enabled: false },
        });
      });
      await act(() => {
        dispatchMessageNewEvent(client, generateMessage(), channel);
      });

      expect(markRead).toHaveBeenCalledTimes(1);
    });
  });

  // D5: a dot (`channel.state.softUnread`) is cleared when the channel opens with it, or once the
  // list has left the live bottom and come back. A dot set while the list sits at the bottom stays.
  describe('channel marked soft unread', () => {
    type ScrollProps = {
      hasMoreNewer?: boolean;
      isAtTrueBottom?: boolean;
      isMessageListScrolledToBottom?: boolean;
      messageListIsThread?: boolean;
    };
    const atLiveBottom: Required<ScrollProps> = {
      hasMoreNewer: false,
      isAtTrueBottom: true,
      isMessageListScrolledToBottom: true,
      messageListIsThread: false,
    };

    const setup = async ({
      empty = false,
      softUnread,
    }: {
      empty?: boolean;
      softUnread: boolean;
    }) => {
      const channelData = empty ? emptyChannelData() : readLastMessageChannelData();
      const [ownRead] = channelData.read;
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [
          {
            ...channelData,
            channel: { config: { read_events: true } },
            read: [{ ...ownRead, ...(softUnread ? { soft_unread: true } : {}) }],
          },
        ],
        customUser: ownRead.user,
      });
      return { channel, client, ownUser: ownRead.user };
    };

    const renderWithProps = async ({
      channel,
      client,
      initialProps = atLiveBottom,
      strict = false,
    }: {
      channel: Channel;
      client: StreamChat;
      initialProps?: ScrollProps;
      strict?: boolean;
    }) => {
      const markRead = vi
        .spyOn(client.messageDeliveryReporter, 'throttledMarkRead')
        .mockImplementation(() => undefined);
      const Root = strict ? React.StrictMode : React.Fragment;
      const wrapper = ({ children }: React.PropsWithChildren) => (
        <Root>
          <Chat client={client}>
            <ChannelComponent channel={channel}>{children}</ChannelComponent>
          </Chat>
        </Root>
      );
      let view!: ReturnType<typeof renderHook<void, ScrollProps>>;
      // eslint-disable-next-line require-await
      await act(async () => {
        view = renderHook(
          (props: ScrollProps) =>
            useMarkRead({
              ...atLiveBottom,
              ...props,
            }),
          { initialProps, wrapper },
        );
      });
      const rerender = async (props: ScrollProps) => {
        // eslint-disable-next-line require-await
        await act(async () => {
          view.rerender(props);
        });
      };
      return { markRead, rerender, view };
    };

    // The server's mark without a message, as the LLC applies it.
    const markSoftUnread = async ({
      channel,
      client,
      ownUser,
    }: Awaited<ReturnType<typeof setup>>) => {
      await act(() => {
        dispatchNotificationMarkUnread({
          channel,
          client,
          payload: {
            first_unread_message_id: undefined,
            last_read_at: undefined,
            last_read_message_id: undefined,
            soft_unread: true,
            unread_messages: 0,
          },
          user: ownUser,
        });
      });
      expect(channel.state.softUnread).toBe(true);
    };

    const setDocumentHidden = (hidden: boolean) => {
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
      document.dispatchEvent(new Event('visibilitychange'));
    };

    it('marks read a channel opened with a dot', async () => {
      const ctx = await setup({ softUnread: true });
      const { markRead } = await renderWithProps(ctx);

      expect(markRead).toHaveBeenCalledTimes(1);
      expect(markRead).toHaveBeenCalledWith(ctx.channel);
    });

    it('marks read an empty channel opened with a dot', async () => {
      const ctx = await setup({ empty: true, softUnread: true });
      const { markRead } = await renderWithProps(ctx);

      expect(markRead).toHaveBeenCalledTimes(1);
    });

    it('marks read a channel opened with a dot once the list reaches the live bottom', async () => {
      const ctx = await setup({ softUnread: true });
      const { markRead, rerender } = await renderWithProps({
        ...ctx,
        initialProps: { isMessageListScrolledToBottom: false },
      });
      expect(markRead).not.toHaveBeenCalled();

      await rerender(atLiveBottom);
      expect(markRead).toHaveBeenCalledTimes(1);
    });

    it('does not mark read again at the live bottom after the dot of the opened channel was handled', async () => {
      const ctx = await setup({ softUnread: true });
      const { markRead } = await renderWithProps(ctx);
      expect(markRead).toHaveBeenCalledTimes(1);

      // `throttledMarkRead` is mocked, so the dot is still there: the next decision must not count it.
      await act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(markRead).toHaveBeenCalledTimes(1);
    });

    it('marks read a channel opened with a dot while the tab is hidden once the tab is shown', async () => {
      const ctx = await setup({ softUnread: true });
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      const { markRead } = await renderWithProps(ctx);

      // A check re-run while the tab is hidden neither marks read nor uses up the dot.
      await act(() => {
        ctx.channel.configState.partialNext({
          readEvents: {
            ...ctx.channel.config.readEvents,
            localUnreadCountEnabled: true,
          },
        });
      });
      expect(markRead).not.toHaveBeenCalled();

      await act(() => setDocumentHidden(false));
      expect(markRead).toHaveBeenCalledTimes(1);
    });

    it('marks read a channel opened with a dot once in StrictMode', async () => {
      const ctx = await setup({ softUnread: true });
      const { markRead } = await renderWithProps({ ...ctx, strict: true });

      expect(markRead).toHaveBeenCalledTimes(1);
    });

    describe('dot set while the list sits at the live bottom', () => {
      it('stays when the tab is hidden and shown again', async () => {
        const ctx = await setup({ softUnread: false });
        const { markRead } = await renderWithProps(ctx);
        await markSoftUnread(ctx);

        await act(() => setDocumentHidden(true));
        expect(ctx.channel.messagePaginator.isViewingLive).toBe(false);
        await act(() => setDocumentHidden(false));
        expect(ctx.channel.messagePaginator.isViewingLive).toBe(true);

        expect(markRead).not.toHaveBeenCalled();
      });

      it('stays when the read config re-runs the check at the bottom', async () => {
        const ctx = await setup({ softUnread: false });
        const { markRead } = await renderWithProps(ctx);
        await markSoftUnread(ctx);

        await act(() => {
          ctx.channel.configState.partialNext({
            readEvents: {
              ...ctx.channel.config.readEvents,
              localUnreadCountEnabled: true,
            },
          });
        });
        expect(markRead).not.toHaveBeenCalled();
      });

      it.each([
        ['scrolling up', { isMessageListScrolledToBottom: false }],
        ['leaving the true bottom', { isAtTrueBottom: false }],
        ['jumping to an older window', { hasMoreNewer: true }],
      ])('clears after %s and coming back', async (_, away) => {
        const ctx = await setup({ softUnread: false });
        const { markRead, rerender } = await renderWithProps(ctx);
        await markSoftUnread(ctx);

        await rerender({ ...atLiveBottom, ...away });
        expect(markRead).not.toHaveBeenCalled();

        await rerender(atLiveBottom);
        expect(markRead).toHaveBeenCalledTimes(1);
      });

      it('stays after an earlier dot was cleared by scrolling away and back', async () => {
        const ctx = await setup({ softUnread: false });
        const { markRead, rerender } = await renderWithProps(ctx);
        await markSoftUnread(ctx);
        await rerender({ isMessageListScrolledToBottom: false });
        await rerender(atLiveBottom);
        expect(markRead).toHaveBeenCalledTimes(1);

        // `throttledMarkRead` is mocked, so the dot is still there, as one set again would be.
        await act(() => setDocumentHidden(true));
        await act(() => setDocumentHidden(false));
        await act(() => {
          ctx.channel.configState.partialNext({
            readEvents: {
              ...ctx.channel.config.readEvents,
              localUnreadCountEnabled: true,
            },
          });
        });
        expect(markRead).toHaveBeenCalledTimes(1);
      });
    });

    it('clears a dot set while the list was away from the bottom once it comes back', async () => {
      const ctx = await setup({ softUnread: false });
      const { markRead, rerender } = await renderWithProps({
        ...ctx,
        initialProps: { isMessageListScrolledToBottom: false },
      });
      await markSoftUnread(ctx);
      expect(markRead).not.toHaveBeenCalled();

      await rerender(atLiveBottom);
      expect(markRead).toHaveBeenCalledTimes(1);
    });

    it('clears a dot set while the tab was hidden only after the list leaves the bottom and comes back', async () => {
      const ctx = await setup({ softUnread: false });
      const { markRead, rerender } = await renderWithProps(ctx);

      await act(() => setDocumentHidden(true));
      await markSoftUnread(ctx);
      await act(() => setDocumentHidden(false));
      expect(markRead).not.toHaveBeenCalled();

      await rerender({ isMessageListScrolledToBottom: false });
      await rerender(atLiveBottom);
      expect(markRead).toHaveBeenCalledTimes(1);
    });

    it('clears a dot once the tab is shown when the list left the bottom while the tab was hidden', async () => {
      const ctx = await setup({ softUnread: false });
      const { markRead, rerender } = await renderWithProps(ctx);
      await markSoftUnread(ctx);

      await act(() => setDocumentHidden(true));
      await rerender({ isAtTrueBottom: false });
      await rerender(atLiveBottom);
      expect(markRead).not.toHaveBeenCalled();

      await act(() => setDocumentHidden(false));
      expect(markRead).toHaveBeenCalledTimes(1);
    });

    it('keeps a dot set at the bottom of a channel opened while the tab was hidden', async () => {
      const ctx = await setup({ softUnread: false });
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      const { markRead } = await renderWithProps(ctx);
      await markSoftUnread(ctx);

      await act(() => setDocumentHidden(false));
      expect(markRead).not.toHaveBeenCalled();
    });

    // Known limitation (spec, UI design: "Mark as Read from the menu on the open channel"). A read
    // that leaves the unread snapshot, then a mark without a message, leaves the separator up, and
    // the hook marks nothing read while it is. The dot clears once the separator is dismissed and
    // the list leaves the bottom and comes back.
    it('keeps the dot while a separator from an earlier mark from a message is shown', async () => {
      const ctx = await setup({ softUnread: false });
      const { markRead, rerender } = await renderWithProps(ctx);
      const lastMessageId = ctx.channel.messagePaginator.latestMessage?.id;

      await act(() => {
        dispatchNotificationMarkUnread({
          channel: ctx.channel,
          client: ctx.client,
          payload: {
            first_unread_message_id: lastMessageId,
            unread_messages: 1,
          },
          user: ctx.ownUser,
        });
      });
      expect(
        ctx.channel.messagePaginator.unreadStateSnapshot.getLatestValue()
          .firstUnreadMessageId,
      ).toBe(lastMessageId);

      // "Mark as Read" from the channel menu: the count goes to 0, the snapshot stays.
      await act(() => {
        dispatchNotificationMarkRead({
          channel: ctx.channel,
          client: ctx.client,
          payload: { last_read_message_id: lastMessageId },
          user: ctx.ownUser,
        });
      });
      expect(ctx.channel.state.unreadCount).toBe(0);
      expect(
        ctx.channel.messagePaginator.unreadStateSnapshot.getLatestValue()
          .firstUnreadMessageId,
      ).toBe(lastMessageId);

      await markSoftUnread(ctx);

      await rerender({ isMessageListScrolledToBottom: false });
      await rerender(atLiveBottom);
      expect(markRead).not.toHaveBeenCalled();

      await act(() => {
        ctx.channel.messagePaginator.clearUnreadSnapshot();
      });
      await rerender({ isMessageListScrolledToBottom: false });
      await rerender(atLiveBottom);
      expect(markRead).toHaveBeenCalledTimes(1);
    });

    it('ignores the dot in a thread list', async () => {
      const ctx = await setup({ softUnread: true });
      const { markRead, rerender } = await renderWithProps({
        ...ctx,
        initialProps: { messageListIsThread: true },
      });
      await rerender({ isMessageListScrolledToBottom: false, messageListIsThread: true });
      await rerender({ messageListIsThread: true });

      expect(markRead).not.toHaveBeenCalled();
    });
  });
});
