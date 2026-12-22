import { fromPartial } from '@total-typescript/shoehorn';
import type { Channel, Event, StreamChat, UserResponse } from 'stream-chat';
import { convertDateToTimestamp } from '../generator/time';

export default ({
  channel,
  client,
  messageId,
  type = 'played',
  user,
}: {
  channel: Channel;
  client: StreamChat;
  messageId: string;
  type?: string;
  user: UserResponse;
}) => {
  const created_at = convertDateToTimestamp();
  client.dispatchEvent(
    fromPartial<Event>({
      channel_id: channel.id,
      channel_type: channel.type,
      cid: channel.cid,
      created_at,
      mark: { created_at, message_id: messageId, type, user_id: user.id },
      type: 'message.mark_added',
      user,
    }),
  );
};
