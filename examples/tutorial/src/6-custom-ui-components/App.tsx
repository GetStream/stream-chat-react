import { type MouseEvent, useEffect } from 'react';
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
  useInteractionAnnouncements,
  useMessageContext,
  useTranslationContext,
  useWorkspaceNavigation,
  WithComponents,
} from 'stream-chat-react';
import {
  ChatView,
  type ChatViewSlotRenderers,
  type DeriveWorkspaceNavigation,
  Slot,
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
  onSelect,
  previewedMessage,
}: ChannelListItemUIProps) => {
  const { openChannel } = useWorkspaceNavigation();
  const { announceInteraction } = useInteractionAnnouncements();
  const { t } = useTranslationContext();

  // Undefined when the SDK can't name the channel from its `name` or its members: show the
  // SDK's own "Unnamed channel" copy.
  const title = displayTitle ?? t('common.unnamedChannel.text', 'Unnamed channel');

  // A search result passes `onSelect`, which also loads the channel. Otherwise, passing the click
  // event lets `deriveWorkspaceNavigation` below open the channel beside the current one on
  // ⌘/ctrl-click, and screen readers hear which channel opened, as with the default row.
  const handleClick = (event: MouseEvent) => {
    if (onSelect) return onSelect(event);
    openChannel(channel, { event });
    if (!active) announceInteraction('channel.opened', { name: title });
  };

  return (
    <button
      aria-pressed={active}
      onClick={handleClick}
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
        // Null without a channel `name` or, in a DM, the other member's name: the avatar then
        // shows its person icon.
        userName={avatarName ?? undefined}
      />
      {/* `minWidth: 0` lets the text column shrink below its content, so a long title or preview
          is cut off with an ellipsis instead of squeezing the avatar out of the row. */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={ellipsis}>{title}</div>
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

// One view ("channels") with two slots side by side. Each `<Slot/>` renders what is open in it, a
// channel or a thread, through `slotRenderers`. Declared outside the component, because
// `<ChatView/>` resets its layout when it gets a new array.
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
  const client = useCreateChatClient({
    apiKey,
    tokenOrProvider: tokenProvider,
    userData: user,
  });

  // A `ChannelPaginator` holds the channel list's filters and sort order, and the channels it has
  // loaded. Registered on `client.channelManager`, the list stays up to date as messages and other
  // events arrive. `<ChannelNavigation/>` renders one list per registered paginator.
  useEffect(() => {
    if (!client) return;
    const paginator = new ChannelPaginator({
      client,
      filters,
      id: 'channels:default',
      paginatorOptions: { pageSize: 10 },
      sort,
    });
    client.channelManager.insertPaginator({ paginator });
    return () => {
      client.channelManager.removePaginator(paginator);
    };
  }, [client]);

  if (!client) return <div>Setting up client & connection...</div>;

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
