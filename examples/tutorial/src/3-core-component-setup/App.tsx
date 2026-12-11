import { useEffect, useState } from 'react';
import type { ClientUser, Channel as StreamChannel } from 'stream-chat';
import {
  Channel,
  ChannelHeader,
  Chat,
  MessageComposer,
  MessageList,
  ThreadHeader,
  useCreateChatClient,
} from 'stream-chat-react';

import { ChatView, ThreadSlot } from 'stream-chat-react/slot-layout';

import 'stream-chat-react/dist/css/index.css';
import './layout.css';
import { apiKey, tokenProvider, userId, userName } from '../2-client-setup/credentials';

const user: ClientUser = {
  id: userId,
  name: userName,
  image: `https://getstream.io/random_png/?name=${userName}`,
};

// A thread opens in a slot of the `<ChatView/>` layout: a message's "Thread Reply" action asks
// workspace navigation to open it. The channel renders outside the slots, so the only slot is the
// thread's.
const chatViewLayouts = [{ id: 'channels' as const, slots: ['thread'] }];

const ChannelWorkspace = ({ channel }: { channel: StreamChannel }) => (
  <>
    <Channel channel={channel}>
      <ChannelHeader />
      <MessageList />
      <MessageComposer />
    </Channel>
    {/* `<ThreadSlot/>` renders the thread open in the slot inside a `<Thread/>`, and nothing
        while no thread is open. */}
    <ThreadSlot slot='thread'>
      <ThreadHeader />
      <MessageList />
      <MessageComposer />
    </ThreadSlot>
  </>
);

const App = () => {
  const [channel, setChannel] = useState<StreamChannel>();
  const client = useCreateChatClient({
    apiKey,
    tokenOrProvider: tokenProvider,
    userData: user,
  });

  useEffect(() => {
    if (!client) return;

    const initChannel = async () => {
      // The id includes the user's id, so each user creates a channel of their own: `members`
      // only applies when `Channel.watch()` creates the channel, not when it already exists.
      const channel = client.channel('messaging', `react-tutorial-${userId}`, {
        members: [{ user_id: userId }],
        // the channel's own fields, such as its name and image, go under `custom`
        custom: {
          image: 'https://getstream.io/random_png/?name=react',
          name: 'Talk about React',
        },
      });

      // `<Channel/>` shows a channel but doesn't load it, so the app loads it here. A re-run of
      // this effect gets the same channel object back from `client.channel()`. `channel.watch()`
      // sends nothing for a channel that is already watched and loaded, and joins a watch in
      // flight, so the re-run sends one request at most.
      await channel.watch();

      setChannel(channel);
    };

    initChannel().catch((error) => {
      console.error('Failed to initialize tutorial channel', error);
    });
  }, [client]);

  if (!client) return <div>Setting up client & connection...</div>;
  // Shown until `channel.watch()` finishes: `<Channel/>` has no loading state of its own.
  if (!channel) return <div>Loading tutorial channel...</div>;

  return (
    <Chat client={client}>
      <ChatView
        layouts={chatViewLayouts}
        views={{ channels: <ChannelWorkspace channel={channel} /> }}
      />
    </Chat>
  );
};

export default App;
