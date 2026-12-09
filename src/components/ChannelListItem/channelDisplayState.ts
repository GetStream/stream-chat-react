import type {
  Channel,
  ChannelDataState,
  ChannelMemberResponse,
  MembersState,
} from 'stream-chat';

import { extractDisplayInfo } from '../Avatar/utils';
import type { GroupChannelDisplayInfo, GroupChannelDisplayInfoMember } from './utils';

/** The channel state a channel's display name, image and group info are derived from. */
export type ChannelDisplayState = {
  data: Channel['data'];
  /** `channel.state.memberCount`: the channel's `member_count`, 0 until the server reports it. */
  memberCount?: number;
  members: Record<string, ChannelMemberResponse>;
};

/**
 * Selects {@link ChannelDisplayState} from `channel.state`. The client replaces a member when its
 * user updates, and `channel.data` changes on `channel.updated`, so subscribers re-derive the
 * display info only for the channels that changed.
 */
export const channelDisplayStateSelector = (
  state: ChannelDataState & MembersState,
): ChannelDisplayState => ({
  data: state.data,
  memberCount: state.memberCount,
  members: state.members,
});

export const resolveChannelDisplayState = (
  channelDisplayState: ChannelDisplayState | undefined,
  fallbackDisplayState: ChannelDisplayState | undefined,
) => {
  const { data = {}, members = {} } = channelDisplayState ?? {};
  if (Object.keys(data).length > 0 || Object.keys(members).length > 0) {
    return channelDisplayState;
  }

  const resolvedDisplayState = fallbackDisplayState ?? channelDisplayState;
  return resolvedDisplayState;
};

/**
 * How many members the channel has: the larger of its `member_count` and the loaded members.
 * `channel.state.members` holds only the loaded ones, so a group queried with a member limit would
 * look like a DM by them alone. `member_count` changes only on a query or `channel.updated`, not on
 * `member.added`, so the loaded members count an addition at once.
 */
const getMemberCount = ({ memberCount, members }: ChannelDisplayState) =>
  Math.max(memberCount ?? 0, Object.keys(members).length);

const getOtherMembers = ({ members }: ChannelDisplayState, currentUserId?: string) =>
  Object.values(members).filter((m) => m.user?.id !== currentUserId);

/**
 * Whether the channel is a group: more than two members, counted by its `member_count` when known,
 * or, given `currentUserId`, two loaded members neither of whom is the current user (a moderator
 * viewing someone else's DM), which the title already names after both.
 */
export const isGroupChannelState = (state: ChannelDisplayState, currentUserId?: string) =>
  getMemberCount(state) > 2 ||
  (currentUserId !== undefined && getOtherMembers(state, currentUserId).length >= 2);

/**
 * Members are counted by the channel's `member_count` when known (see `getMemberCount`).
 *
 * 1. data.custom.name
 * 2. DM (exactly 2 members): other member's name, then directMessageLabel
 * 3. Group (3+ members): comma-separated list of 2 other loaded members' names (no ellipsis)
 * 4. undefined otherwise
 */
export const deriveChannelDisplayName = (
  state: ChannelDisplayState,
  directMessageLabel: string,
  currentUserId: string | undefined,
): string | undefined => {
  const name = state.data?.custom?.name;
  if (name && typeof name === 'string') return name;

  const otherMembers = getOtherMembers(state, currentUserId);

  if (getMemberCount(state) === 2 && otherMembers.length === 1) {
    return otherMembers[0].user?.name || directMessageLabel;
  }
  if (otherMembers.length >= 2) {
    const names = otherMembers
      .map((m) => m.user?.name)
      .filter(Boolean)
      .slice(0, 2) as string[];
    if (names.length > 0) return names.join(', ');
  }
  return undefined;
};

/**
 * The name a channel avatar takes its initials from: data.custom.name, else in a DM (2 members by
 * `member_count`) the other member's user.name. Never an ID or a placeholder such as "Direct message", so without
 * one the avatar shows its fallback icon.
 */
export const deriveChannelAvatarName = (
  state: ChannelDisplayState,
  currentUserId: string | undefined,
): string | undefined => {
  const name = state.data?.custom?.name;
  if (name && typeof name === 'string') return name;

  // A DM: two members by `member_count` (or loaded, without one), one of them the current user.
  const otherMembers = getOtherMembers(state, currentUserId);
  if (getMemberCount(state) !== 2 || otherMembers.length !== 1) return undefined;
  return otherMembers[0].user?.name || undefined;
};

/**
 * data.custom.image, or for a DM (2 members by `member_count`, one of them the current user) the
 * other member's user.image.
 */
export const deriveChannelDisplayImage = (
  state: ChannelDisplayState,
  currentUserId?: string,
): string | undefined => {
  const image = state.data?.custom?.image;
  if (image && typeof image === 'string') return image;

  // Without `currentUserId` (the exported `getChannelDisplayImage`), the first member stands in.
  const otherMembers = getOtherMembers(state, currentUserId);
  if (
    getMemberCount(state) === 2 &&
    (currentUserId === undefined || otherMembers.length === 1)
  ) {
    const otherImage = otherMembers[0]?.user?.image;
    if (otherImage && typeof otherImage === 'string') return otherImage;
  }
  return undefined;
};

/**
 * The loaded members shown for a group channel (3+ members by `member_count`); undefined for a DM
 * or an empty channel. Every loaded member gets a tile, the current user too; one with no name and
 * no image shows the person icon. With fewer than 2 loaded, `members` is empty: a single tile would
 * read as a DM with that member, so the avatar shows the channel name's initials or the people icon.
 */
export const deriveGroupChannelDisplayInfo = (
  state: ChannelDisplayState,
  currentUserId?: string,
): GroupChannelDisplayInfo | undefined => {
  if (!isGroupChannelState(state, currentUserId)) return;

  const displayMembers: GroupChannelDisplayInfoMember[] = [];
  for (const member of Object.values(state.members)) {
    if (member.user) displayMembers.push(extractDisplayInfo(member));
  }
  return { members: displayMembers.length < 2 ? [] : displayMembers };
};
