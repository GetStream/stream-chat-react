import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  type Channel as ChannelType,
  formatMessage,
  type StreamChat,
  type Thread,
} from 'stream-chat';

import { MessageBounceProvider, useMessageBounceContext } from '../MessageBounceContext';
import { MessageProvider } from '../MessageContext';
import { Channel } from '../../components/Channel';
import { Chat } from '../../components/Chat';
import { ThreadProvider } from '../../components/Threads';
import {
  generateMember,
  generateMessage,
  generateUser,
  getTestClientWithUser,
  initChannelFromData,
  mockMessageContext,
} from '../../mock-builders';

const ann = generateUser({ id: 'ann' });

const DeleteBouncedMessage = () => {
  const { handleDelete } = useMessageBounceContext();

  return (
    <button onClick={handleDelete} type='button'>
      Delete
    </button>
  );
};

const bouncedMessage = (fields: Record<string, unknown> = {}) =>
  formatMessage(
    generateMessage({
      moderation: { action: 'bounce' },
      type: 'error',
      user: ann,
      ...fields,
    }),
  );

describe('MessageBounceProvider', () => {
  let client: StreamChat;
  let channel: ChannelType;

  beforeEach(async () => {
    client = await getTestClientWithUser(ann);
    channel = await initChannelFromData({
      channelData: { channel: { own_capabilities: ['send-message', 'send-reply'] } },
      client,
      defaultGenerateChannelOptions: { members: [generateMember({ user: ann })] },
    });
  });

  const renderBounced = (message: ReturnType<typeof bouncedMessage>, thread?: Thread) =>
    render(
      <Chat client={client}>
        <Channel channel={channel}>
          <ThreadProvider thread={thread}>
            <MessageProvider value={mockMessageContext({ message })}>
              <MessageBounceProvider>
                <DeleteBouncedMessage />
              </MessageBounceProvider>
            </MessageProvider>
          </ThreadProvider>
        </Channel>
      </Chat>,
    );

  it('removes a bounced channel message from the channel list', () => {
    const message = bouncedMessage({ cid: channel.cid });
    channel.messagePaginator.ingestItem(message);
    renderBounced(message);

    fireEvent.click(screen.getByText('Delete'));

    expect(channel.messagePaginator.getItem(message.id)).toBeUndefined();
  });

  it('removes a bounced thread reply from the thread', () => {
    const parentMessage = formatMessage(generateMessage({ cid: channel.cid, user: ann }));
    const thread = client.threads.ensure({ channel, parentMessage });
    const reply = bouncedMessage({ cid: channel.cid, parent_id: parentMessage.id });
    thread.messagePaginator.ingestItem(reply);
    expect(thread.messagePaginator.getItem(reply.id)).toBeDefined();
    renderBounced(reply, thread);

    fireEvent.click(screen.getByText('Delete'));

    expect(thread.messagePaginator.getItem(reply.id)).toBeUndefined();
  });
});
