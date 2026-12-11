import { useEffect, useState } from 'react';
import type {
  Attachment as AttachmentType,
  ClientUser,
  Channel as StreamChannel,
} from 'stream-chat';
import {
  Attachment,
  AttachmentPreviewList,
  type AttachmentPreviewListProps,
  type AttachmentProps,
  Channel,
  ChannelHeader,
  Chat,
  MessageComposer,
  MessageList,
  RemoveAttachmentPreviewButton,
  ThreadHeader,
  UnsupportedAttachmentPreview,
  type UnsupportedAttachmentPreviewProps,
  useCreateChatClient,
  WithComponents,
} from 'stream-chat-react';

import { ChatView, ThreadSlot } from 'stream-chat-react/slot-layout';

import './layout.css';
import { apiKey, tokenProvider, userId, userName } from '../2-client-setup/credentials';

const user: ClientUser = {
  id: userId,
  name: userName,
  image: `https://getstream.io/random_png/?name=${userName}`,
};

const attachments: AttachmentType[] = [
  {
    type: 'product',
    // fields the attachment API doesn't define go under `custom`; ./stream-chat.d.ts declares
    // their types
    custom: {
      image: 'https://images-na.ssl-images-amazon.com/images/I/71k0cry-ceL._SL1500_.jpg',
      name: 'iPhone',
      url: 'https://www.apple.com/iphone/',
    },
  },
];

const isProductAttachment = (
  attachment: AttachmentProps['attachments'] extends Array<infer T> ? T : never,
): attachment is AttachmentType => 'type' in attachment && attachment.type === 'product';

const CustomAttachment = (props: AttachmentProps) => {
  const { attachments } = props;
  const [attachment] = attachments || [];
  if (attachment && isProductAttachment(attachment)) {
    return (
      <div
        style={{
          background: '#ffffff',
          borderRadius: '24px',
          boxShadow: '0 10px 30px rgba(15, 23, 42, 0.08)',
          padding: '12px',
        }}
      >
        <div style={{ color: '#0f172a', fontSize: '12px', fontWeight: 700 }}>
          Product recommendation
        </div>
        <a href={attachment.custom?.url} rel='noreferrer' target='_blank'>
          <img
            alt='custom-attachment'
            height='120'
            src={attachment.custom?.image}
            style={{ borderRadius: '18px', marginTop: '8px', objectFit: 'cover' }}
          />
          <div style={{ color: '#334155', marginTop: '8px' }}>
            {attachment.custom?.name}
          </div>
        </a>
      </div>
    );
  }

  return <Attachment {...props} />;
};

// The composer has no preview of its own for a custom attachment type, so editing a message that
// carries a product would list it as unsupported. `<AttachmentPreviewList/>` takes the component
// for those: the product gets a card like the one in the message, and any other unknown type keeps
// the default.
const ProductAttachmentPreview = (props: UnsupportedAttachmentPreviewProps) => {
  const { attachment, removeAttachments } = props;
  if (attachment.type !== 'product') return <UnsupportedAttachmentPreview {...props} />;

  return (
    <div
      style={{
        alignItems: 'center',
        background: '#ffffff',
        borderRadius: '16px',
        boxShadow: '0 10px 30px rgba(15, 23, 42, 0.08)',
        display: 'flex',
        gap: '12px',
        height: '72px',
        padding: '8px 12px 8px 8px',
        position: 'relative',
        width: '290px',
      }}
    >
      <img
        alt=''
        height='56'
        src={attachment.custom?.image}
        style={{ borderRadius: '12px', objectFit: 'cover' }}
        width='56'
      />
      <div style={{ minWidth: 0 }}>
        <div style={{ color: '#0f172a', fontSize: '12px', fontWeight: 700 }}>
          Product recommendation
        </div>
        <div style={{ color: '#334155', marginTop: '4px' }}>
          {attachment.custom?.name}
        </div>
      </div>
      <RemoveAttachmentPreviewButton
        onClick={() => removeAttachments([attachment.localMetadata.id])}
      />
    </div>
  );
};

const ProductAttachmentPreviewList = (props: AttachmentPreviewListProps) => (
  <AttachmentPreviewList
    {...props}
    UnsupportedAttachmentPreview={ProductAttachmentPreview}
  />
);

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
    {/* The custom attachment renders in the thread too: the `<WithComponents/>` in `App` wraps
        both panels. */}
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
      // One channel per user, as in Step 3: `members` only applies when the channel is created.
      const channel = client.channel('messaging', `react-tutorial-products-${userId}`, {
        members: [{ user_id: userId }],
        custom: {
          image: 'https://getstream.io/random_png/?name=products',
          name: 'Product recommendations',
        },
      });

      // `<Channel/>` shows a channel but doesn't load it, so the app loads it here.
      // `channel.watch()` sends nothing for a channel that is already watched and loaded, and joins
      // a watch in flight, so a re-run of this effect sends one request at most.
      await channel.watch();

      // the channel's message paginator holds the messages loaded so far
      const hasProductMessage = (channel.messagePaginator.items ?? []).some((message) =>
        message.attachments?.some(
          (attachment) => 'type' in attachment && attachment.type === 'product',
        ),
      );

      if (!hasProductMessage) {
        // `Channel.sendMessage()` takes the message under `message`
        await channel.sendMessage({
          message: {
            text: 'Your selected product is out of stock, would you like to select one of these alternatives?',
            attachments,
          },
        });
      }

      setChannel(channel);
    };

    initChannel().catch((error) => {
      console.error('Failed to initialize attachments', error);
    });
  }, [client]);

  if (!client) return <div>Setting up client & connection...</div>;
  if (!channel) return <div>Loading tutorial channel...</div>;

  return (
    <WithComponents
      overrides={{
        Attachment: CustomAttachment,
        AttachmentPreviewList: ProductAttachmentPreviewList,
      }}
    >
      <Chat client={client} theme='custom-theme'>
        <ChatView
          layouts={chatViewLayouts}
          views={{ channels: <ChannelWorkspace channel={channel} /> }}
        />
      </Chat>
    </WithComponents>
  );
};

export default App;
