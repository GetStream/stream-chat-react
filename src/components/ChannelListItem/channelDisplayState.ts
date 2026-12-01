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

/**
 * How many members the channel has: its `member_count` when the server reported one, else the
 * loaded members. `channel.state.members` holds only the loaded ones, so a group queried with a
 * member limit would otherwise look like a DM.
 */
const getMemberCount = ({ memberCount, members }: ChannelDisplayState) =>
  memberCount || Object.keys(members).length;

/** Whether the channel has more than two members, counted by its `member_count` when known. */
export const isGroupChannelState = (state: ChannelDisplayState) =>
  getMemberCount(state) > 2;

/**
 * 1. data.custom.name
 * 2. DM (exactly 2 members): other member's name, then directMessageLabel
 * 3. Group (3+ members): comma-separated list of 2 other members' names (no ellipsis)
 * 4. undefined otherwise
 */
export const deriveChannelDisplayName = (
  { data, members }: ChannelDisplayState,
  directMessageLabel: string,
  currentUserId: string | undefined,
): string | undefined => {
  const name = data?.custom?.name;
  if (name && typeof name === 'string') return name;

  const memberList = Object.values(members);
  const otherMembers = memberList.filter((m) => m.user?.id !== currentUserId);

  if (memberList.length === 2 && otherMembers.length === 1) {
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
  const otherMembers = Object.values(state.members).filter(
    (m) => m.user?.id !== currentUserId,
  );
  if (getMemberCount(state) !== 2 || otherMembers.length !== 1) return undefined;
  return otherMembers[0].user?.name || undefined;
};

/** data.custom.image, or for a DM (2 members) the other member's user.image. */
export const deriveChannelDisplayImage = (
  { data, members }: ChannelDisplayState,
  currentUserId?: string,
): string | undefined => {
  const image = data?.custom?.image;
  if (image && typeof image === 'string') return image;

  const memberList = Object.values(members);
  if (memberList.length === 2) {
    const other = memberList.find((m) => m.user?.id !== currentUserId);
    const otherImage = other?.user?.image;
    if (otherImage && typeof otherImage === 'string') return otherImage;
  }
  return undefined;
};

/** The members shown for a group channel (3+ members); undefined for a DM or an empty channel. */
export const deriveGroupChannelDisplayInfo = ({
  members,
}: ChannelDisplayState): GroupChannelDisplayInfo | undefined => {
  const memberList = Object.values(members);
  if (memberList.length <= 2) return;

  const displayMembers: GroupChannelDisplayInfoMember[] = [];
  for (const member of memberList) {
    const { user } = member;
    if (!user?.name && !user?.image) continue;
    displayMembers.push(extractDisplayInfo(member));
  }
  return { members: displayMembers };
};
