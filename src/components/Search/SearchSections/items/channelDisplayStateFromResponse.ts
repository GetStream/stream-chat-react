import type { ChannelResponse } from 'stream-chat';

import type { ChannelDisplayState } from '../../../ChannelListItem/channelDisplayState';

/**
 * The display state of a search result's channel, from the `ChannelResponse` the search returned,
 * for `useChannelPreviewInfo`'s `fallbackDisplayState`. The rows draw from the result, not from a
 * `Channel`, so drawing one stores nothing. Unlike a scheduled message's channel summary, a
 * `ChannelResponse` keeps its `name` and `image` in `custom`, where the display helpers read them.
 */
export const channelDisplayStateFromResponse = (
  channel: ChannelResponse,
): ChannelDisplayState => ({
  data: channel,
  memberCount: channel.member_count,
  members: Object.fromEntries(
    (channel.members ?? []).map((member) => [member.user_id, member]),
  ),
});

/**
 * How many members a result's channel has: the larger of its `member_count` and the members the
 * result carries, as the channel list counts them.
 */
export const getResponseMemberCount = (channel: ChannelResponse) =>
  Math.max(channel.member_count ?? 0, channel.members?.length ?? 0);
