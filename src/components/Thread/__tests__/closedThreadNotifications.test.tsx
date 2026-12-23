import React from 'react';
import { act, render, type RenderOptions, screen } from '@testing-library/react';
import { Thread as StreamThread } from 'stream-chat';
import type { Channel as StreamChannel, StreamChat } from 'stream-chat';

import { Channel } from '../../Channel';
import { Chat } from '../../Chat';
import { MessageList, VirtualizedMessageList } from '../../MessageList';
import { type NotificationApi, useNotificationApi } from '../../Notifications';
import { ThreadContext, ThreadProvider } from '../../Threads';
import { generateMessage, initClientWithChannels } from '../../../mock-builders';

const NOTICE = 'Thread action failed';

const renderWithTranslations = async (
  ui: React.ReactElement,
  options?: RenderOptions,
) => {
  const result = render(ui, options);
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

  return result;
};

const channelNotices = () => screen.queryByTestId('channel-panel')?.textContent ?? '';
const threadNotices = () => screen.queryByTestId('thread-panel')?.textContent ?? '';

const setup = async () => {
  const {
    channels: [channel],
    client,
  } = await initClientWithChannels({
    channelsData: [{ channel: { id: 'channel-a', type: 'messaging' } }],
  });
  const [threadA, threadB] = ['parent-a', 'parent-b'].map(
    (id) => new StreamThread({ channel, client, parentMessage: generateMessage({ id }) }),
  );

  return { channel, client, threadA, threadB };
};

let threadApi: NotificationApi;

const ThreadNotifier = () => {
  threadApi = useNotificationApi();
  return null;
};

type WorkspaceProps = {
  channel: StreamChannel;
  client: StreamChat;
  List?: React.ComponentType;
  Provider?: React.ComponentType<React.PropsWithChildren<{ thread: StreamThread }>>;
  thread?: StreamThread;
};

const Workspace = ({
  channel,
  client,
  List = MessageList,
  Provider = ThreadProvider,
  thread,
}: WorkspaceProps) => (
  <Chat client={client}>
    <div data-testid='channel-panel'>
      <Channel channel={channel}>
        <List />
      </Channel>
    </div>
    {thread && (
      <div data-testid='thread-panel'>
        <Provider thread={thread}>
          <List />
          <ThreadNotifier />
        </Provider>
      </div>
    )}
  </Chat>
);

const failJumpInThread = (client: StreamChat, thread: StreamThread) =>
  act(() => {
    client.notifications.addError({
      message: NOTICE,
      origin: {
        context: { channel: thread.channel, messageId: 'm1', thread },
        emitter: 'MessagePaginator.jumpToMessage',
      },
    });
  });

const failUploadInThread = (client: StreamChat, thread: StreamThread) =>
  act(() => {
    client.notifications.addError({
      message: NOTICE,
      origin: {
        context: { composer: thread.messageComposer },
        emitter: 'AttachmentManager',
      },
    });
  });

const failActionInThread = () =>
  act(() => {
    threadApi.addNotification({
      emitter: 'MessageActions',
      message: NOTICE,
      severity: 'error',
    });
  });

describe.each([
  ['MessageList', MessageList],
  ['VirtualizedMessageList', VirtualizedMessageList],
])('notifications of a closed thread, with %s', (_, List) => {
  describe.each([
    ['a failed jump', failJumpInThread],
    ['a thread composer', failUploadInThread],
    ['a component in the thread', failActionInThread],
  ])('raised by %s', (__, raiseNotice) => {
    it('stay in the thread while it is open', async () => {
      const { channel, client, threadA } = await setup();
      const workspace = { channel, client, List };
      await renderWithTranslations(<Workspace {...workspace} thread={threadA} />);

      raiseNotice(client, threadA);

      expect(threadNotices()).toContain(NOTICE);
      expect(channelNotices()).not.toContain(NOTICE);
    });

    it('show in the channel, and in no other thread, once it closes', async () => {
      const { channel, client, threadA, threadB } = await setup();
      const workspace = { channel, client, List };
      const { rerender } = await renderWithTranslations(
        <Workspace {...workspace} thread={threadA} />,
      );

      rerender(<Workspace {...workspace} />);
      raiseNotice(client, threadA);
      expect(channelNotices()).toContain(NOTICE);

      rerender(<Workspace {...workspace} thread={threadB} />);
      expect(channelNotices()).toContain(NOTICE);
      expect(threadNotices()).not.toContain(NOTICE);
    });

    it('move to the channel at once when another thread replaces it', async () => {
      const { channel, client, threadA, threadB } = await setup();
      const workspace = { channel, client, List };
      const { rerender } = await renderWithTranslations(
        <Workspace {...workspace} thread={threadA} />,
      );
      raiseNotice(client, threadA);

      rerender(<Workspace {...workspace} thread={threadB} />);

      expect(threadNotices()).not.toContain(NOTICE);
      expect(channelNotices()).toContain(NOTICE);
    });
  });
});

describe('notifications of a closed thread', () => {
  it('return to the thread when it opens again', async () => {
    const { channel, client, threadA } = await setup();
    const { rerender } = await renderWithTranslations(
      <Workspace channel={channel} client={client} />,
    );
    failJumpInThread(client, threadA);

    rerender(<Workspace channel={channel} client={client} thread={threadA} />);

    expect(threadNotices()).toContain(NOTICE);
  });

  it('stay in the thread while a second panel still shows it', async () => {
    const { channel, client, threadA } = await setup();
    const SecondPanel = ({ isOpen }: { isOpen: boolean }) => (
      <>
        <Workspace channel={channel} client={client} thread={threadA} />
        {isOpen && (
          <Chat client={client}>
            <ThreadProvider thread={threadA}>
              <MessageList />
            </ThreadProvider>
          </Chat>
        )}
      </>
    );
    const { rerender } = await renderWithTranslations(<SecondPanel isOpen />);

    rerender(<SecondPanel isOpen={false} />);
    failJumpInThread(client, threadA);

    expect(threadNotices()).toContain(NOTICE);
    expect(channelNotices()).not.toContain(NOTICE);
  });

  it('show in the channel after StrictMode mounts and unmounts the thread', async () => {
    const { channel, client, threadA } = await setup();
    const workspace = { channel, client };
    const { rerender } = await renderWithTranslations(
      <Workspace {...workspace} thread={threadA} />,
      {
        wrapper: React.StrictMode,
      },
    );
    failJumpInThread(client, threadA);
    expect(channelNotices()).not.toContain(NOTICE);

    rerender(<Workspace {...workspace} />);

    expect(channelNotices()).toContain(NOTICE);
  });

  it('do not depend on ThreadProvider when an app provides ThreadContext itself', async () => {
    const { channel, client, threadA } = await setup();
    const RawThreadProvider: WorkspaceProps['Provider'] = ({ children, thread }) => (
      <ThreadContext.Provider value={thread}>{children}</ThreadContext.Provider>
    );
    await renderWithTranslations(
      <Workspace
        channel={channel}
        client={client}
        Provider={RawThreadProvider}
        thread={threadA}
      />,
    );

    failJumpInThread(client, threadA);

    expect(threadNotices()).toContain(NOTICE);
    expect(channelNotices()).not.toContain(NOTICE);
  });
});

describe('notifications of an open thread without a notification list', () => {
  it('do not fall back to the channel', async () => {
    const { channel, client, threadA } = await setup();
    await renderWithTranslations(
      <Chat client={client}>
        <div data-testid='channel-panel'>
          <Channel channel={channel}>
            <MessageList />
          </Channel>
        </div>
        <ThreadProvider thread={threadA}>Custom thread view</ThreadProvider>
      </Chat>,
    );

    failJumpInThread(client, threadA);

    expect(channelNotices()).not.toContain(NOTICE);
  });
});
