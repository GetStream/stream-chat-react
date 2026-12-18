import { act, cleanup, render } from '@testing-library/react';
import React from 'react';
import { fromPartial } from '@total-typescript/shoehorn';
import { StateStore } from '@stream-io/state-store';
import { ChannelWatchStatus } from 'stream-chat';
import type {
  ChannelConfig,
  LocalMessage,
  Channel as StreamChannel,
  StreamChat,
  Thread as StreamThread,
  ThreadState,
} from 'stream-chat';

import { ChatProvider, ComponentProvider } from '../../../context';

import {
  generateMessage,
  generateUser,
  initClientWithChannels,
  mockChatContext,
  mockComponentContext,
} from '../../../mock-builders';

import { Thread } from '../Thread';
import { useThreadContext } from '../../Threads';
import { NotificationTargetProvider, useNotificationTarget } from '../../Notifications';
import type { ComponentContextValue } from '../../../context';

let chatClient: StreamChat;
let channel: StreamChannel;
const alice = generateUser({ id: 'alice', name: 'alice' });
const bob = generateUser({ id: 'bob', name: 'bob' });
const parentMessage = generateMessage({ reply_count: 2, user: alice });
const reply1 = generateMessage({ parent_id: parentMessage.id, user: bob });
const reply2 = generateMessage({ parent_id: parentMessage.id, user: alice });

const makeThread = (
  opts: {
    isLoading?: boolean;
    isStateStale?: boolean;
    items?: LocalMessage[] | undefined;
    parentMessage?: LocalMessage;
    replies?: boolean;
    replyCount?: number;
  } = {},
) => {
  const { isLoading = false, isStateStale = false, replies = true } = opts;
  const parent = opts.parentMessage ?? parentMessage;
  // `ThreadState.replyCount` mirrors the parent message's `reply_count`, so derive it instead of
  // setting both independently.
  const replyCount = opts.replyCount ?? parent.reply_count ?? 0;
  // A destructuring default cannot tell an explicit `undefined` (replies not fetched yet) from
  // "not provided".
  const items = 'items' in opts ? opts.items : [reply1, reply2];
  const deactivate = vi.fn();
  const reload = vi.fn(() => Promise.resolve());
  const thread = fromPartial<StreamThread>({
    channel: fromPartial({
      cid: 'messaging:thread-test',
      // A real store: `Thread` subscribes to the resolved configuration, not the non-reactive
      // `channel.config` getter, so a stub with only `getLatestValue` is not enough.
      configState: new StateStore(
        fromPartial<ChannelConfig>({ replies: { enabled: replies } }),
      ),
    }),
    configState: undefined,
    deactivate,
    id: parent.id,
    messagePaginator: {
      state: new StateStore(fromPartial({ isLoading, items, lastQueryError: undefined })),
    },
    reload,
    state: new StateStore<ThreadState>(
      fromPartial<ThreadState>({ isStateStale, parentMessage: parent, replyCount }),
    ),
  });
  return { deactivate, reload, thread };
};

const renderComponent = ({
  // `Thread` composes nothing itself, so the tests give it a marker child to assert on.
  children = <div data-testid='thread-content' />,
  componentOverrides = {},
  threadInstance = makeThread().thread,
}: {
  children?: React.ReactNode;
  componentOverrides?: Partial<ComponentContextValue>;
  threadInstance?: StreamThread;
} = {}) =>
  render(
    <ChatProvider value={mockChatContext({ client: chatClient })}>
      <ComponentProvider value={mockComponentContext({ ...componentOverrides })}>
        <Thread thread={threadInstance}>{children}</Thread>
      </ComponentProvider>
    </ChatProvider>,
  );

describe('Thread', () => {
  beforeAll(async () => {
    ({
      channels: [channel],
      client: chatClient,
    } = await initClientWithChannels());
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('should render its children inside the thread container', () => {
    const { container, getByTestId } = renderComponent();

    expect(getByTestId('thread-content')).toBeInTheDocument();
    expect(container.querySelector('.str-chat__thread')).toContainElement(
      getByTestId('thread-content'),
    );
  });

  it('should render no UI of its own beyond the container', () => {
    const { container } = renderComponent({ children: null });

    expect(container.querySelector('.str-chat__thread')).toBeEmptyDOMElement();
  });

  it('should provide the thread to its children', () => {
    const { thread } = makeThread();
    const ThreadProbe = () => (
      <div data-testid='probe' data-thread-id={useThreadContext()?.id} />
    );

    const { getByTestId } = renderComponent({
      children: <ThreadProbe />,
      threadInstance: thread,
    });

    expect(getByTestId('probe')).toHaveAttribute('data-thread-id', thread.id);
  });

  it('should name the thread panel for notifications emitted inside it, over an enclosing panel', () => {
    const NotificationTargetProbe = () => (
      <div data-panel={useNotificationTarget()} data-testid='notification-target' />
    );

    const { getByTestId } = render(
      <ChatProvider value={mockChatContext({ client: chatClient })}>
        <ComponentProvider value={mockComponentContext()}>
          <NotificationTargetProvider panel='channel'>
            <Thread thread={makeThread().thread}>
              <NotificationTargetProbe />
            </Thread>
          </NotificationTargetProvider>
        </ComponentProvider>
      </ChatProvider>,
    );

    expect(getByTestId('notification-target')).toHaveAttribute('data-panel', 'thread');
  });

  /** A thread opened the way the SDK opens one, with its fetch stubbed to succeed. */
  const ensureThread = (parent: LocalMessage) => {
    const thread = chatClient.threads.ensure({ channel, parentMessage: parent });
    const reload = vi.spyOn(thread, 'reload').mockImplementation(() => {
      thread.state.partialNext({ isStateStale: false });
      return Promise.resolve();
    });
    return { reload, thread };
  };

  it('should load a thread built by `client.threads.ensure()` exactly once when opened', () => {
    const { reload, thread } = ensureThread(
      generateMessage({
        cid: channel.cid,
        id: 'ensure-parent',
        reply_count: 2,
        user: alice,
      }),
    );
    const { rerender } = renderComponent({ threadInstance: thread });
    rerender(
      <ChatProvider value={mockChatContext({ client: chatClient })}>
        <ComponentProvider value={mockComponentContext()}>
          <Thread thread={thread}>
            <div data-testid='thread-content' />
          </Thread>
        </ComponentProvider>
      </ChatProvider>,
    );

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('should not fetch when reopening a thread that is still registered', () => {
    const { reload, thread } = ensureThread(
      generateMessage({
        cid: channel.cid,
        id: 'reopen-parent',
        reply_count: 2,
        user: alice,
      }),
    );
    const { unmount } = renderComponent({ threadInstance: thread });
    unmount();

    const reopened = chatClient.threads.ensure({
      channel,
      parentMessage: thread.state.getLatestValue().parentMessage,
    });
    renderComponent({ threadInstance: reopened });

    expect(reopened).toBe(thread);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('should leave the opened thread out of the thread list', () => {
    // An opened thread stays live through the manager's store; `Thread` does not list it.
    const { thread } = ensureThread(
      generateMessage({
        cid: channel.cid,
        id: 'unlisted-parent',
        reply_count: 2,
        user: alice,
      }),
    );
    renderComponent({ threadInstance: thread });

    expect(chatClient.threads.get(thread.id)).toBe(thread);
    expect(chatClient.threads.paginator.getItem(thread.id)).toBeUndefined();
  });

  it('should not reload a non-stale thread', () => {
    // Listed threads and `getThreadAndHydrate()` instances arrive loaded, so opening one is free.
    const { reload, thread } = makeThread({
      parentMessage: generateMessage({ id: 'fresh-parent', reply_count: 2, user: alice }),
    });
    renderComponent({ threadInstance: thread });

    expect(reload).not.toHaveBeenCalled();
  });

  it('should not reload a thread whose parent message has no replies yet', () => {
    // The thread does not exist server-side until its first reply, so `GET /threads/:id` can only
    // 404 here: opening a reply-less message to write the first reply must not query.
    const { reload, thread } = makeThread({
      items: undefined,
      parentMessage: generateMessage({
        id: 'never-created-parent',
        reply_count: 0,
        user: alice,
      }),
    });
    renderComponent({ threadInstance: thread });

    expect(reload).not.toHaveBeenCalled();
  });

  it('should not load a thread built by `ensure()` for a parent without replies in a watched channel', () => {
    // There is no server-side thread to load yet (`getThread` would answer 404), so `ensure()`
    // builds it up to date. It is registered, so its first reply arrives as an event, not a load.
    channel.watchStatus = ChannelWatchStatus.Watching;
    const { reload, thread } = ensureThread(
      generateMessage({
        cid: channel.cid,
        id: 'first-reply-parent',
        reply_count: 0,
        user: alice,
      }),
    );
    renderComponent({ threadInstance: thread });
    expect(thread.state.getLatestValue().isStateStale).toBe(false);
    expect(reload).not.toHaveBeenCalled();

    act(() => {
      thread.state.partialNext({ replyCount: 1 });
    });

    expect(reload).not.toHaveBeenCalled();
  });

  it('should load a thread built by `ensure()` in a channel that is not watched, whatever its reply count', () => {
    // The parent's reply count misses the replies sent since an unwatched channel was loaded.
    channel.watchStatus = ChannelWatchStatus.NotWatching;
    try {
      const { reload, thread } = ensureThread(
        generateMessage({
          cid: channel.cid,
          id: 'unwatched-parent',
          reply_count: 0,
          user: alice,
        }),
      );
      renderComponent({ threadInstance: thread });

      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      channel.watchStatus = ChannelWatchStatus.Watching;
    }
  });

  it('should load a stale thread whose parent reports no replies, and again once it reports one', () => {
    // A thread never created server-side answers not-found, which leaves it stale (the stub
    // resolves without clearing it), so it loads again once its parent reports a reply.
    const { reload, thread } = makeThread({
      isStateStale: true,
      // `[]`: a reopened thread has replies loaded, so only its staleness can trigger the load.
      items: [],
      parentMessage: generateMessage({
        id: 'stale-never-created-parent',
        reply_count: 0,
        user: alice,
      }),
    });
    renderComponent({ threadInstance: thread });
    expect(reload).toHaveBeenCalledTimes(1);

    act(() => {
      thread.state.partialNext({ replyCount: 3 });
    });

    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('should load again once a load settles if the parent reported a reply during it', async () => {
    const { reload, thread } = makeThread({
      isStateStale: true,
      items: [],
      parentMessage: generateMessage({
        id: 'reply-during-load-parent',
        reply_count: 0,
        user: alice,
      }),
    });
    // the first load stays in flight until settled below, then answers not-found (stays stale)
    let settle = () => {};
    reload.mockImplementationOnce(() => {
      thread.state.partialNext({ isLoading: true });
      return new Promise<void>((resolve) => {
        settle = () => {
          thread.state.partialNext({ isLoading: false });
          resolve();
        };
      });
    });
    renderComponent({ threadInstance: thread });
    expect(reload).toHaveBeenCalledTimes(1);

    act(() => {
      thread.state.partialNext({ replyCount: 1 });
    });
    expect(reload).toHaveBeenCalledTimes(1);

    await act(async () => {
      settle();
      await Promise.resolve();
    });

    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('should not load again when a load settles and nothing changed during it', async () => {
    const { reload, thread } = makeThread({
      isStateStale: true,
      items: [],
      parentMessage: generateMessage({
        id: 'unchanged-during-load-parent',
        reply_count: 0,
        user: alice,
      }),
    });
    let settle = () => {};
    reload.mockImplementationOnce(() => {
      thread.state.partialNext({ isLoading: true });
      return new Promise<void>((resolve) => {
        settle = () => {
          thread.state.partialNext({ isLoading: false });
          resolve();
        };
      });
    });
    renderComponent({ threadInstance: thread });

    await act(async () => {
      settle();
      await Promise.resolve();
    });

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('should reload a stale thread that has replies', () => {
    const { reload, thread } = makeThread({
      isStateStale: true,
      parentMessage: generateMessage({
        id: 'stale-parent',
        reply_count: 2,
        user: alice,
      }),
    });
    renderComponent({ threadInstance: thread });

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('should handle a rejected load', () => {
    const { reload, thread } = makeThread({
      isStateStale: true,
      parentMessage: generateMessage({
        id: 'load-failed-parent',
        reply_count: 2,
        user: alice,
      }),
    });
    const rejectedLoad = Promise.reject(new Error('replies failed'));
    const handleRejection = vi.spyOn(rejectedLoad, 'catch');
    reload.mockReturnValueOnce(rejectedLoad);

    renderComponent({ threadInstance: thread });

    expect(reload).toHaveBeenCalledTimes(1);
    expect(handleRejection).toHaveBeenCalledTimes(1);
  });

  it('should render null if replies is disabled', () => {
    const { thread } = makeThread({ replies: false });
    const { container } = renderComponent({ threadInstance: thread });

    expect(container).toBeEmptyDOMElement();
  });

  it('should stop rendering when replies is disabled after mount', () => {
    // Guards the subscription: reading the non-reactive `channel.config` getter would leave an open
    // thread rendered after `client.config` disabled replies.
    const { thread } = makeThread({ replies: true });
    const { container } = renderComponent({ threadInstance: thread });
    expect(container).not.toBeEmptyDOMElement();

    act(() => {
      thread.channel.configState.partialNext(
        fromPartial<ChannelConfig>({ replies: { enabled: false } }),
      );
    });

    expect(container).toBeEmptyDOMElement();
  });
});
