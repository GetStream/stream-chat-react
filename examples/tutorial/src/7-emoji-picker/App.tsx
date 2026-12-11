import { useEffect } from 'react';
import type {
  ChannelFilters,
  ClientUser,
  SortParamRequest,
  TextComposerMiddleware,
} from 'stream-chat';
import { ChannelPaginator } from 'stream-chat';
import {
  Channel,
  ChannelHeader,
  ChannelNavigation,
  Chat,
  MessageComposer,
  MessageList,
  Thread,
  ThreadHeader,
  useCreateChatClient,
  WithComponents,
} from 'stream-chat-react';
import {
  ChatView,
  type ChatViewSlotRenderers,
  type DeriveWorkspaceNavigation,
  Slot,
} from 'stream-chat-react/slot-layout';
import { createTextComposerEmojiMiddleware, EmojiPicker } from 'stream-chat-react/emojis';

import { init, SearchIndex } from 'emoji-mart';
import data from '@emoji-mart/data';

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

init({ data });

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

  // Every composer - channel and thread, existing and new - gets emoji autocomplete: typing a
  // `:shortcode` suggests matching emojis. The function returned from the setup function removes
  // the middleware again, and the effect's cleanup unregisters the setup function.
  useEffect(() => {
    if (!client) return;
    client.config.setSetupFunction('messageComposer', ({ composer }) => {
      // One middleware per composer, so composers don't share suggestions. The cast is needed
      // because the SDK types this middleware for emoji suggestions only, while the composer takes
      // middleware for any suggestion.
      const emojiMiddleware = createTextComposerEmojiMiddleware(
        SearchIndex,
      ) as TextComposerMiddleware;

      composer.textComposer.middlewareExecutor.insert({
        middleware: [emojiMiddleware],
        position: { before: 'stream-io/text-composer/mentions-middleware' },
        unique: true,
      });

      return () => composer.textComposer.middlewareExecutor.remove(emojiMiddleware.id);
    });
    return () => client.config.setSetupFunction('messageComposer', null);
  }, [client]);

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
    <Chat client={client}>
      <WithComponents overrides={{ EmojiPicker }}>
        <ChatView
          deriveWorkspaceNavigation={deriveWorkspaceNavigation}
          layouts={chatViewLayouts}
          slotRenderers={slotRenderers}
          views={{ channels: <ChannelsWorkspace /> }}
        />
      </WithComponents>
    </Chat>
  );
};

export default App;
