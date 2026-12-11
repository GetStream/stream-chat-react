import React, { StrictMode } from 'react';
import { render, waitFor } from '@testing-library/react';
import type {
  LocalMessage,
  Channel as StreamChannel,
  StreamChat,
  Thread as StreamThread,
} from 'stream-chat';

import { Thread } from '../Thread';
import { Channel } from '../../Channel';
import { Chat } from '../../Chat';
import { MessageList } from '../../MessageList';
import { generateMessage, initClientWithChannels } from '../../../mock-builders';

const OLDER_PAGE_START = new Date('2020-01-01T00:00:00.000Z').getTime();
const NEWEST_REPLY_ID = 'newest-reply-9';
const JUMP_TARGET_ID = 'older-reply-2';
const OLDEST_PAGE_START = new Date('2019-01-01T00:00:00.000Z').getTime();
const LATE_JUMP_TARGET_ID = 'oldest-reply-2';

const parentMessage = generateMessage({ id: 'parent', reply_count: 15 });

const toReply = (message: ReturnType<typeof generateMessage>, cid: string) =>
  ({ ...message, cid, parent_id: parentMessage.id }) as LocalMessage;

const newestReplies = Array.from({ length: 10 }, (_, index) =>
  generateMessage({ id: `newest-reply-${index}` }),
);

const olderReplies = Array.from({ length: 5 }, (_, index) =>
  generateMessage({
    created_at: new Date(OLDER_PAGE_START + index * 1000).toISOString(),
    id: `older-reply-${index}`,
  }),
);

const oldestReplies = Array.from({ length: 5 }, (_, index) =>
  generateMessage({
    created_at: new Date(OLDEST_PAGE_START + index * 1000).toISOString(),
    id: `oldest-reply-${index}`,
  }),
);

const setUpThreads = async () => {
  const {
    channels: [channel],
    client,
  } = await initClientWithChannels({
    channelsData: [{ channel: { id: 'channel-a', type: 'messaging' } }],
  });
  const thread = client.threads.ensure({
    channel,
    parentMessage: { ...parentMessage, cid: channel.cid } as LocalMessage,
  });
  const otherThread = client.threads.ensure({
    channel,
    parentMessage: generateMessage({
      cid: channel.cid,
      id: 'other-parent',
    }) as LocalMessage,
  });
  [thread, otherThread].forEach((each) => {
    vi.spyOn(each, 'reload').mockResolvedValue(undefined);
    each.state.partialNext({ isStateStale: false });
  });
  thread.messagePaginator.setItems({
    isFirstPage: true,
    isLastPage: true,
    valueOrFactory: newestReplies.map((reply) => toReply(reply, channel.cid)),
  });

  return { channel, client, otherThread, thread };
};

const showOlderPage = (thread: StreamThread) => {
  thread.messagePaginator.ingestPage({
    page: olderReplies.map((reply) => toReply(reply, thread.channel.cid)),
    policy: 'strict-overlap-only',
    setActive: true,
  });
};

const jumpToOlderReply = async (thread: StreamThread) => {
  showOlderPage(thread);
  await thread.messagePaginator.jumpToMessage(JUMP_TARGET_ID);
};

const holdJumpResponse = (
  client: StreamChat,
  channel: StreamChannel,
  replies: ReturnType<typeof generateMessage>[],
) => {
  let respondToJump: () => void = () => undefined;
  vi.spyOn(client, 'getReplies').mockImplementation(
    () =>
      new Promise((resolve) => {
        respondToJump = () =>
          resolve({
            duration: '0',
            messages: replies.map((reply) => toReply(reply, channel.cid)),
          } as unknown as Awaited<ReturnType<StreamChat['getReplies']>>);
      }),
  );

  return () => respondToJump();
};

const shownReplyIds = (thread: StreamThread) =>
  (thread.messagePaginator.items ?? []).map(({ id }) => id);

const focusedReplyId = (thread: StreamThread) =>
  thread.messagePaginator.messageFocusSignal.getLatestValue().signal?.messageId;

const renderThread = ({
  channel,
  client,
  thread,
}: {
  channel: StreamChannel;
  client: StreamChat;
  thread: StreamThread;
}) => (
  <Chat client={client}>
    <Channel channel={channel}>
      <Thread thread={thread}>
        <MessageList />
      </Thread>
    </Channel>
  </Chat>
);

const flushMicrotasks = () => new Promise<void>((resolve) => setTimeout(resolve));

describe('leaving a thread', () => {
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

  it('returns a list left on older replies to the newest replies', async () => {
    const { channel, client, otherThread, thread } = await setUpThreads();
    const { rerender } = render(renderThread({ channel, client, thread }));
    await jumpToOlderReply(thread);
    expect(thread.messagePaginator.isActiveIntervalAtHead).toBe(false);

    rerender(renderThread({ channel, client, thread: otherThread }));

    await waitFor(() =>
      expect(thread.messagePaginator.isActiveIntervalAtHead).toBe(true),
    );
    expect(shownReplyIds(thread)).toContain(NEWEST_REPLY_ID);
  });

  it('drops the highlight of a jumped-to reply that was not seen', async () => {
    const { channel, client, otherThread, thread } = await setUpThreads();
    const { rerender } = render(renderThread({ channel, client, thread }));
    await jumpToOlderReply(thread);
    expect(focusedReplyId(thread)).toBe(JUMP_TARGET_ID);

    rerender(renderThread({ channel, client, thread: otherThread }));

    await waitFor(() => expect(focusedReplyId(thread)).toBeUndefined());
  });

  it('shows the newest replies and no highlight when the thread is reopened', async () => {
    const { channel, client, otherThread, thread } = await setUpThreads();
    const { container, rerender } = render(renderThread({ channel, client, thread }));
    await jumpToOlderReply(thread);

    rerender(renderThread({ channel, client, thread: otherThread }));
    await flushMicrotasks();
    rerender(renderThread({ channel, client, thread }));

    await waitFor(() =>
      expect(
        container.querySelector(`[data-message-id="${NEWEST_REPLY_ID}"]`),
      ).toBeInTheDocument(),
    );
    expect(
      container.querySelector(`[data-message-id="${JUMP_TARGET_ID}"]`),
    ).not.toBeInTheDocument();
    expect(focusedReplyId(thread)).toBeUndefined();
  });

  it('drops a jump still in flight when the thread is left', async () => {
    const { channel, client, otherThread, thread } = await setUpThreads();
    const respondToJump = holdJumpResponse(client, channel, olderReplies);
    const { rerender } = render(renderThread({ channel, client, thread }));
    const jump = thread.messagePaginator.jumpToMessage(JUMP_TARGET_ID);
    expect(thread.messagePaginator.isLoading).toBe(true);

    rerender(renderThread({ channel, client, thread: otherThread }));
    await flushMicrotasks();
    respondToJump();

    await expect(jump).resolves.toBe(false);
    expect(thread.messagePaginator.isActiveIntervalAtHead).toBe(true);
    expect(focusedReplyId(thread)).toBeUndefined();
  });

  it('drops a jump from older replies still in flight when the thread is left', async () => {
    const { channel, client, otherThread, thread } = await setUpThreads();
    const { container, rerender } = render(renderThread({ channel, client, thread }));
    await jumpToOlderReply(thread);
    const respondToJump = holdJumpResponse(client, channel, oldestReplies);
    const jumpToTheLatestMessage = vi.spyOn(
      thread.messagePaginator,
      'jumpToTheLatestMessage',
    );
    const lateJump = thread.messagePaginator.jumpToMessage(LATE_JUMP_TARGET_ID);
    expect(thread.messagePaginator.isLoading).toBe(true);

    rerender(renderThread({ channel, client, thread: otherThread }));
    await flushMicrotasks();
    respondToJump();
    await expect(lateJump).resolves.toBe(false);
    rerender(renderThread({ channel, client, thread }));

    expect(jumpToTheLatestMessage).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(
        container.querySelector(`[data-message-id="${NEWEST_REPLY_ID}"]`),
      ).toBeInTheDocument(),
    );
    expect(
      container.querySelector(`[data-message-id="${LATE_JUMP_TARGET_ID}"]`),
    ).not.toBeInTheDocument();
    expect(focusedReplyId(thread)).toBeUndefined();
  });

  it('keeps the jumped-to replies while another Thread still shows the thread', async () => {
    const { channel, client, thread } = await setUpThreads();
    const { rerender } = render(
      <Chat client={client}>
        <Channel channel={channel}>
          <Thread thread={thread}>
            <MessageList />
          </Thread>
          <Thread thread={thread}>
            <MessageList />
          </Thread>
        </Channel>
      </Chat>,
    );
    await jumpToOlderReply(thread);

    rerender(renderThread({ channel, client, thread }));
    await flushMicrotasks();

    expect(thread.messagePaginator.isActiveIntervalAtHead).toBe(false);
    expect(focusedReplyId(thread)).toBe(JUMP_TARGET_ID);
  });

  it('keeps a jump made before the thread opens under StrictMode', async () => {
    const { channel, client, thread } = await setUpThreads();
    await jumpToOlderReply(thread);

    render(<StrictMode>{renderThread({ channel, client, thread })}</StrictMode>);
    await flushMicrotasks();

    expect(thread.messagePaginator.isActiveIntervalAtHead).toBe(false);
    expect(focusedReplyId(thread)).toBe(JUMP_TARGET_ID);
  });

  it('sends no query for a thread torn down when the chat unmounts', async () => {
    const { channel, client, thread } = await setUpThreads();
    const { unmount } = render(renderThread({ channel, client, thread }));
    await jumpToOlderReply(thread);
    const getReplies = vi.spyOn(client, 'getReplies');
    const jumpToTheLatestMessage = vi.spyOn(
      thread.messagePaginator,
      'jumpToTheLatestMessage',
    );

    unmount();
    await flushMicrotasks();

    expect(thread.hasSubscriptions).toBe(false);
    expect(jumpToTheLatestMessage).not.toHaveBeenCalled();
    expect(getReplies).not.toHaveBeenCalled();
  });

  it('leaves the channel list alone when only the thread is left', async () => {
    const { channel, client, otherThread, thread } = await setUpThreads();
    const jumpToTheLatestChannelMessage = vi.spyOn(
      channel.messagePaginator,
      'jumpToTheLatestMessage',
    );
    const { rerender } = render(renderThread({ channel, client, thread }));
    await jumpToOlderReply(thread);

    rerender(renderThread({ channel, client, thread: otherThread }));
    await flushMicrotasks();

    expect(jumpToTheLatestChannelMessage).not.toHaveBeenCalled();
  });
});
