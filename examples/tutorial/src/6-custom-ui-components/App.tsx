import { useEffect, useState } from 'react';
import type { ChannelFilters, ClientUser, SortParamRequest } from 'stream-chat';
import { ChannelPaginator } from 'stream-chat';
import {
  Channel,
  ChannelAvatar,
  ChannelHeader,
  type ChannelListItemUIProps,
  ChannelNavigation,
  Chat,
  MessageComposer,
  MessageList,
  SummarizedMessagePreview,
  Thread,
  ThreadHeader,
  useCreateChatClient,
  useMessageContext,
  useTranslationContext,
  WithComponents,
} from 'stream-chat-react';
import {
  ChatView,
  type ChatViewSlotRenderers,
  type DeriveWorkspaceNavigation,
  Slot,
  useChatViewNavigation,
} from 'stream-chat-react/slot-layout';

import './layout.css';
import { apiKey, tokenProvider, userId, userName } from '../2-client-setup/credentials';

const user: ClientUser = {
  id: userId,
  name: userName,
  image: `https://getstream.io/random_png/?name=${userName}`,
};

const sort: SortParamRequest[] = [{ direction: -1, field: 'last_message_at' }];
const filters: ChannelFilters = {
  type: 'messaging',
  members: { $in: [userId] },
};

const ellipsis = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
} as const;

const CustomChannelListItem = ({
  active,
  avatarName,
  channel,
  displayImage,
  displayTitle,
  previewedMessage,
}: ChannelListItemUIProps) => {
  // Selection is one navigation model: open the channel into a layout slot.
  const { open } = useChatViewNavigation();
  const { t } = useTranslationContext();

  return (
    <button
      aria-pressed={active}
      // A plain click replaces the open channel; ⌘/ctrl-click opens it beside, in the other slot.
      onClick={(event) =>
        open(
          { key: channel.cid ?? undefined, kind: 'channel', source: channel },
          { additive: event.metaKey || event.ctrlKey },
        )
      }
      style={{
        width: '100%',
        padding: '12px',
        display: 'flex',
        gap: '12px',
        border: 'none',
        background: active
          ? 'var(--str-chat__background-utility-selected)'
          : 'transparent',
        textAlign: 'left',
        cursor: 'pointer',
        borderRadius: '20px',
      }}
      type='button'
    >
      <ChannelAvatar
        imageUrl={displayImage ?? channel.data?.custom?.image}
        size='xl'
        // Undefined for a channel without a name, so the avatar shows its person icon.
        userName={avatarName ?? undefined}
      />
      {/* `minWidth: 0` lets the text column shrink below its content, so a long title or preview
          is cut off with an ellipsis instead of squeezing the avatar out of the row. */}
      <div style={{ flex: 1, minWidth: 0 }}>
        {/* Undefined for a channel without a name: show the SDK's own "Unnamed channel" copy. */}
        <div style={ellipsis}>
          {displayTitle ?? t('common.unnamedChannel.text', 'Unnamed channel')}
        </div>
        {previewedMessage ? (
          <div style={{ ...ellipsis, fontSize: '14px', opacity: 0.75 }}>
            <SummarizedMessagePreview latestMessage={previewedMessage} />
          </div>
        ) : null}
      </div>
    </button>
  );
};

const CustomMessage = () => {
  const { message } = useMessageContext();
  const isOwnMessage = message.user?.id === userId;
  // The theme's bubble colors from Step 5, so the custom bubble matches the rest of the app.
  const color = isOwnMessage
    ? 'var(--str-chat__chat-text-outgoing)'
    : 'var(--str-chat__chat-text-incoming)';

  return (
    <div
      style={{
        display: 'flex',
        justifyContent: isOwnMessage ? 'flex-end' : 'flex-start',
        padding: '4px 8px',
      }}
    >
      <div
        style={{
          background: isOwnMessage
            ? 'var(--str-chat__chat-bg-outgoing)'
            : 'var(--str-chat__chat-bg-incoming)',
          color,
          borderRadius: '20px',
          boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)',
          maxWidth: 'min(80%, 640px)',
          padding: '12px 16px',
        }}
      >
        <div style={{ fontSize: '13px', fontWeight: 700 }}>{message.user?.name}</div>
        <div>{message.text}</div>
      </div>
    </div>
  );
};

// One view ("channels") with two generic slots side by side. Each `<Slot>` renders whatever is
// open in it - a channel or a thread - through `slotRenderers`. Module-scoped so the references are
// stable (they feed the ChatView layout controller).
const chatViewLayouts = [{ id: 'channels' as const, slots: ['left', 'right'] }];

const slotRenderers: ChatViewSlotRenderers = {
  channel: ({ source }) => (
    <Channel channel={source}>
      <ChannelHeader />
      <MessageList />
      <MessageComposer />
    </Channel>
  ),
  thread: ({ source }) => (
    <Thread thread={source}>
      <ThreadHeader />
      <MessageList />
      <MessageComposer />
    </Thread>
  ),
};

// A plain click on a channel replaces the open one; ⌘/ctrl-click opens it beside, in the other slot.
const deriveWorkspaceNavigation: DeriveWorkspaceNavigation = (base) => ({
  openChannel: (channel, options) =>
    base.openChannel(channel, {
      ...options,
      additive:
        options?.additive ?? !!(options?.event?.metaKey || options?.event?.ctrlKey),
    }),
});

const ChannelsWorkspace = () => (
  <>
    <ChannelNavigation />
    {/* The slots' own container, so `layout.css` can react to the width they share. */}
    <div className='channel-slots'>
      <Slot slot='left' />
      <Slot slot='right' />
    </div>
  </>
);

const App = () => {
  const [isReady, setIsReady] = useState(false);
  const client = useCreateChatClient({
    apiKey,
    tokenOrProvider: tokenProvider,
    userData: user,
  });

  // Channel-list query config (filters/sort) lives on a `ChannelPaginator`. The list is registered
  // on `client.channelManager` — the orchestrator instantiated together with the client, which
  // keeps every registered list in sync with WS events. `<ChannelNavigation>` renders one list per
  // registered paginator.
  useEffect(() => {
    if (!client) return;
    const paginator = new ChannelPaginator({
      client,
      filters,
      id: 'channels:default',
      sort,
    });
    client.channelManager.insertPaginator({ paginator });
    return () => {
      client.channelManager.removePaginator(paginator);
    };
  }, [client]);

  useEffect(() => {
    if (!client) return;

    const initChannel = async () => {
      // The id includes the user's id, so each user creates a channel of their own: `members`
      // only applies when `Channel.watch()` creates the channel, not when it already exists.
      const channel = client.channel('messaging', `react-tutorial-${userId}`, {
        members: [userId],
        // custom channel fields live under `custom` since v10
        custom: {
          image: 'https://getstream.io/random_png/?name=react-v14',
          name: 'Talk about React',
        },
      });

      // `Channel` binds a channel to its subtree; it does not query one, so initializing is the
      // caller's job. `channel.watch()` sends nothing for a channel already watched and loaded, and
      // joins a watch in flight, so a re-run of this effect still sends one request at most.
      await channel.watch();
      setIsReady(true);
    };

    initChannel().catch((error) => {
      console.error('Failed to initialize tutorial channel', error);
    });
  }, [client]);

  if (!client) return <div>Setting up client & connection...</div>;
  if (!isReady) return <div>Loading tutorial channel...</div>;

  return (
    <WithComponents
      overrides={{
        ChannelListItemUI: CustomChannelListItem,
        MessageUI: CustomMessage,
      }}
    >
      <Chat client={client} theme='custom-theme'>
        <ChatView
          deriveWorkspaceNavigation={deriveWorkspaceNavigation}
          layouts={chatViewLayouts}
          slotRenderers={slotRenderers}
          views={{ channels: <ChannelsWorkspace /> }}
        />
      </Chat>
    </WithComponents>
  );
};

export default App;
