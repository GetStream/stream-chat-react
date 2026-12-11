import { useEffect, useState } from 'react';
import type { ClientUser, Channel as StreamChannel } from 'stream-chat';
import {
  Channel,
  ChannelHeader,
  Chat,
  MessageComposer,
  useCreateChatClient,
  VirtualizedMessageList,
} from 'stream-chat-react';

import './layout.css';
import { apiKey, tokenProvider, userId, userName } from '../2-client-setup/credentials';

const user: ClientUser = {
  id: userId,
  name: userName,
  image: `https://getstream.io/random_png/?name=${userName}`,
};

const App = () => {
  const [channel, setChannel] = useState<StreamChannel>();
  const chatClient = useCreateChatClient({
    apiKey,
    tokenOrProvider: tokenProvider,
    userData: user,
  });

  useEffect(() => {
    if (!chatClient) return;

    const initChannel = async () => {
      const spaceChannel = chatClient.channel('livestream', 'spacex', {
        // the channel's own fields, such as its name and image, go under `custom`
        custom: {
          image: 'https://getstream.io/random_png/?name=spacex',
          name: 'SpaceX launch discussion',
        },
      });

      // `<Channel/>` shows a channel but doesn't load it, so the app loads it here.
      // `spaceChannel.watch()` sends nothing for a channel that is already watched and loaded, and
      // joins a watch in flight, so a re-run of this effect sends one request at most.
      await spaceChannel.watch();
      setChannel(spaceChannel);
    };

    initChannel().catch((error) => {
      console.error('Failed to initialize livestream channel', error);
    });
  }, [chatClient]);

  if (!chatClient) return <div>Setting up client & connection...</div>;
  if (!channel) return <div>Loading tutorial channel...</div>;

  // No `<ChatView/>` and no thread slot: the channel renders on its own, so a thread has nowhere
  // to open. The "Thread Reply" message action does nothing here; the SDK logs a console warning
  // the first time.
  return (
    <Chat client={chatClient} theme='str-chat__theme-dark'>
      <Channel channel={channel}>
        <ChannelHeader />
        <VirtualizedMessageList />
        <MessageComposer focus />
      </Channel>
    </Chat>
  );
};

export default App;
