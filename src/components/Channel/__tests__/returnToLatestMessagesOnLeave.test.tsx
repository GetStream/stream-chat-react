import React, { StrictMode } from 'react';
import { render, waitFor } from '@testing-library/react';
import type { Channel as ChannelType, StreamChat } from 'stream-chat';

import { Channel } from '../Channel';
import { Chat } from '../../Chat';
import { MessageList } from '../../MessageList';
import { generateMessage, initClientWithChannels } from '../../../mock-builders';

const OLDER_PAGE_START = new Date('2020-01-01T00:00:00.000Z').getTime();
const NEWEST_MESSAGE_ID = 'newest-9';
const JUMP_TARGET_ID = 'older-2';
const OLDEST_PAGE_START = new Date('2019-01-01T00:00:00.000Z').getTime();
const LATE_JUMP_TARGET_ID = 'oldest-2';

const newestMessages = Array.from({ length: 10 }, (_, index) =>
  generateMessage({ id: `newest-${index}` }),
);

const olderMessages = Array.from({ length: 5 }, (_, index) =>
  generateMessage({
    created_at: new Date(OLDER_PAGE_START + index * 1000).toISOString(),
    id: `older-${index}`,
  }),
);

const oldestMessages = Array.from({ length: 5 }, (_, index) =>
  generateMessage({
    created_at: new Date(OLDEST_PAGE_START + index * 1000).toISOString(),
    id: `oldest-${index}`,
  }),
);

const setUpChannels = () =>
  initClientWithChannels({
    channelsData: [
      { channel: { id: 'channel-a', type: 'messaging' }, messages: newestMessages },
      { channel: { id: 'channel-b', type: 'messaging' } },
    ],
  });

const showOlderPage = (channel: ChannelType) => {
  channel.messagePaginator.ingestPage({
    page: olderMessages.map((message) => ({ ...message, cid: channel.cid })),
    policy: 'strict-overlap-only',
    setActive: true,
  });
};

const jumpToOlderMessage = async (channel: ChannelType) => {
  showOlderPage(channel);
  await channel.messagePaginator.jumpToMessage(JUMP_TARGET_ID);
};

const holdJumpResponse = (
  channel: ChannelType,
  messages: ReturnType<typeof generateMessage>[],
) => {
  let respondToJump: () => void = () => undefined;
  vi.spyOn(channel, 'requestChannelState').mockImplementation(
    () =>
      new Promise((resolve) => {
        respondToJump = () =>
          resolve({
            channel: channel.data,
            duration: '0',
            members: [],
            messages: messages.map((message) => ({ ...message, cid: channel.cid })),
            pinned_messages: [],
          } as unknown as Awaited<ReturnType<ChannelType['requestChannelState']>>);
      }),
  );

  return () => respondToJump();
};

const shownMessageIds = (channel: ChannelType) =>
  (channel.messagePaginator.items ?? []).map(({ id }) => id);

const focusedMessageId = (channel: ChannelType) =>
  channel.messagePaginator.messageFocusSignal.getLatestValue().signal?.messageId;

const renderChannel = (client: StreamChat, channel: ChannelType) => (
  <Chat client={client}>
    <Channel channel={channel}>
      <MessageList />
    </Channel>
  </Chat>
);

const flushMicrotasks = () => new Promise<void>((resolve) => setTimeout(resolve));

describe('leaving a channel', () => {
  const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;

  beforeAll(() => {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    });
  });

  afterAll(() => {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: originalScrollIntoView,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns a list left on an older page to the newest messages', async () => {
    const {
      channels: [channelA, channelB],
      client,
    } = await setUpChannels();
    const { rerender } = render(renderChannel(client, channelA));
    await jumpToOlderMessage(channelA);
    expect(channelA.messagePaginator.isActiveIntervalAtHead).toBe(false);

    rerender(renderChannel(client, channelB));

    await waitFor(() =>
      expect(channelA.messagePaginator.isActiveIntervalAtHead).toBe(true),
    );
    expect(shownMessageIds(channelA)).toContain(NEWEST_MESSAGE_ID);
  });

  it('drops the highlight of a jumped-to message that was not seen', async () => {
    const {
      channels: [channelA, channelB],
      client,
    } = await setUpChannels();
    const { rerender } = render(renderChannel(client, channelA));
    await jumpToOlderMessage(channelA);
    expect(focusedMessageId(channelA)).toBe(JUMP_TARGET_ID);

    rerender(renderChannel(client, channelB));

    await waitFor(() => expect(focusedMessageId(channelA)).toBeUndefined());
  });

  it('drops the highlight of a jump within the newest messages', async () => {
    const {
      channels: [channelA, channelB],
      client,
    } = await setUpChannels();
    const { rerender } = render(renderChannel(client, channelA));
    await channelA.messagePaginator.jumpToMessage('newest-3');
    const jumpToTheLatestMessage = vi.spyOn(
      channelA.messagePaginator,
      'jumpToTheLatestMessage',
    );

    rerender(renderChannel(client, channelB));

    await waitFor(() => expect(focusedMessageId(channelA)).toBeUndefined());
    expect(jumpToTheLatestMessage).not.toHaveBeenCalled();
  });

  it('shows the newest messages and no highlight when the channel is reopened', async () => {
    const {
      channels: [channelA, channelB],
      client,
    } = await setUpChannels();
    const { container, rerender } = render(renderChannel(client, channelA));
    await jumpToOlderMessage(channelA);

    rerender(renderChannel(client, channelB));
    await flushMicrotasks();
    rerender(renderChannel(client, channelA));

    await waitFor(() =>
      expect(
        container.querySelector(`[data-message-id="${NEWEST_MESSAGE_ID}"]`),
      ).toBeInTheDocument(),
    );
    expect(
      container.querySelector(`[data-message-id="${JUMP_TARGET_ID}"]`),
    ).not.toBeInTheDocument();
    expect(focusedMessageId(channelA)).toBeUndefined();
  });

  it('drops a jump still in flight when the channel is left', async () => {
    const {
      channels: [channelA, channelB],
      client,
    } = await setUpChannels();
    const respondToJump = holdJumpResponse(channelA, olderMessages);
    const { rerender } = render(renderChannel(client, channelA));
    const jump = channelA.messagePaginator.jumpToMessage(JUMP_TARGET_ID);
    expect(channelA.messagePaginator.isLoading).toBe(true);

    rerender(renderChannel(client, channelB));
    await flushMicrotasks();
    respondToJump();

    await expect(jump).resolves.toBe(false);
    expect(channelA.messagePaginator.isActiveIntervalAtHead).toBe(true);
    expect(focusedMessageId(channelA)).toBeUndefined();
  });

  it('drops a jump from an older page still in flight when the channel is left', async () => {
    const {
      channels: [channelA, channelB],
      client,
    } = await setUpChannels();
    const { container, rerender } = render(renderChannel(client, channelA));
    await jumpToOlderMessage(channelA);
    const respondToJump = holdJumpResponse(channelA, oldestMessages);
    const jumpToTheLatestMessage = vi.spyOn(
      channelA.messagePaginator,
      'jumpToTheLatestMessage',
    );
    const lateJump = channelA.messagePaginator.jumpToMessage(LATE_JUMP_TARGET_ID);
    expect(channelA.messagePaginator.isLoading).toBe(true);

    rerender(renderChannel(client, channelB));
    await flushMicrotasks();
    respondToJump();
    await expect(lateJump).resolves.toBe(false);
    rerender(renderChannel(client, channelA));

    expect(jumpToTheLatestMessage).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(
        container.querySelector(`[data-message-id="${NEWEST_MESSAGE_ID}"]`),
      ).toBeInTheDocument(),
    );
    expect(
      container.querySelector(`[data-message-id="${LATE_JUMP_TARGET_ID}"]`),
    ).not.toBeInTheDocument();
    expect(focusedMessageId(channelA)).toBeUndefined();
  });

  it('leaves a channel pending disposal on the jumped-to page', async () => {
    const {
      channels: [channelA, channelB],
      client,
    } = await setUpChannels();
    const { rerender } = render(renderChannel(client, channelA));
    await jumpToOlderMessage(channelA);
    vi.spyOn(channelA, 'pendingDisposal', 'get').mockReturnValue(true);
    const jumpToTheLatestMessage = vi.spyOn(
      channelA.messagePaginator,
      'jumpToTheLatestMessage',
    );

    rerender(renderChannel(client, channelB));
    await flushMicrotasks();

    expect(jumpToTheLatestMessage).not.toHaveBeenCalled();
    expect(channelA.messagePaginator.isActiveIntervalAtHead).toBe(false);
    expect(focusedMessageId(channelA)).toBe(JUMP_TARGET_ID);
  });

  it('keeps the jumped-to page while another Channel still shows the channel', async () => {
    const {
      channels: [channelA],
      client,
    } = await setUpChannels();
    const { rerender } = render(
      <Chat client={client}>
        <Channel channel={channelA}>
          <MessageList />
        </Channel>
        <Channel channel={channelA}>
          <MessageList />
        </Channel>
      </Chat>,
    );
    await jumpToOlderMessage(channelA);

    rerender(renderChannel(client, channelA));
    await flushMicrotasks();

    expect(channelA.messagePaginator.isActiveIntervalAtHead).toBe(false);
    expect(focusedMessageId(channelA)).toBe(JUMP_TARGET_ID);
  });

  it('keeps a jump made before the channel opens under StrictMode', async () => {
    const {
      channels: [channelA],
      client,
    } = await setUpChannels();
    await jumpToOlderMessage(channelA);

    render(<StrictMode>{renderChannel(client, channelA)}</StrictMode>);
    await flushMicrotasks();

    expect(channelA.messagePaginator.isActiveIntervalAtHead).toBe(false);
    expect(focusedMessageId(channelA)).toBe(JUMP_TARGET_ID);
  });
});
