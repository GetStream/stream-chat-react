import type { Channel as StreamChannel } from 'stream-chat';
import type { ChatViewEntityBinding } from 'stream-chat-react/slot-layout';

/**
 * A channel member's profile in a slot: the user and the channel they are looked up in, which is
 * the channel the profile was opened from. It is the SDK's `custom` kind, so the profile depends on
 * nothing else the layout shows.
 */
export type ChannelMemberSource = {
  channel: StreamChannel;
  type: 'channelMember';
  userId: string;
};

export const isChannelMemberSource = (source: unknown): source is ChannelMemberSource =>
  (source as ChannelMemberSource | undefined)?.type === 'channelMember';

/** The binding that opens `userId`'s profile as a member of `channel`. */
export const createChannelMemberBinding = (
  channel: StreamChannel,
  userId: string,
): ChatViewEntityBinding => ({
  key: `channelMember:${channel.cid}:${userId}`,
  kind: 'custom',
  source: { channel, type: 'channelMember', userId } satisfies ChannelMemberSource,
});
