import { useMemo } from 'react';
import type { Channel } from 'stream-chat';

import { useChatContext } from '../../../context';
import { useStateStore } from '../../../store';
import {
  channelDisplayStateSelector,
  deriveChannelAvatarName,
  deriveChannelDisplayImage,
  deriveGroupChannelDisplayInfo,
  isGroupChannelState,
  resolveChannelDisplayState,
} from '../channelDisplayState';
import type { ChannelDisplayState } from '../channelDisplayState';
import type { GroupChannelDisplayInfo } from '../utils';
import { useChannelDisplayName } from './useChannelDisplayName';

const emptyGroupInfo: GroupChannelDisplayInfo = {
  members: [],
  overflowCount: undefined,
};

export type ChannelPreviewInfoParams = {
  /** Channel to read display info from. */
  channel?: Channel;
  fallbackDisplayState?: ChannelDisplayState;
  /** Image to render instead of the channel image. */
  overrideImage?: string;
  /** Title to render instead of the channel display name. Also the avatar name. */
  overrideTitle?: string;
};

/**
 * The title, image and group members a channel preview shows. Derived from the channel's `data`
 * and `members`, so a preview re-renders only when its own channel changes.
 *
 * - `displayTitle`: `overrideTitle`, else the name from `useChannelDisplayName`. Undefined for a
 *   channel without one; the SDK's channel list row, channel header and channel details then show
 *   the translated "Unnamed channel" (`common.unnamedChannel.text`).
 *
 * The channel avatar in the list row, the channel header and channel details is built from it, in
 * this order: `displayImage`; for a group, the `groupChannelDisplayInfo` members; the initials of
 * `avatarName`; the person icon for a DM, the people icon for a group (`isGroupChannel`).
 * - `avatarName`: `overrideTitle`, else the channel's `name`, else in a DM (two members by
 *   `member_count`) the other member's name. Never an ID or a placeholder title.
 * - `isGroupChannel`: whether the channel has more than two members, by its `member_count` when the
 *   server reported one, so a group queried with a member limit is not mistaken for a DM. Also true
 *   for two members neither of whom is the current user.
 */
export const useChannelPreviewInfo = (props: ChannelPreviewInfoParams) => {
  const { channel, fallbackDisplayState, overrideImage, overrideTitle } = props;
  const { client } = useChatContext();

  const channelDisplayName = useChannelDisplayName(channel, fallbackDisplayState);
  const displayTitle = overrideTitle ?? channelDisplayName;

  const channelDisplayState = useStateStore(channel?.state, channelDisplayStateSelector);
  const currentUserId = client.userID ?? undefined;

  const displayState = resolveChannelDisplayState(
    channelDisplayState,
    fallbackDisplayState,
  );
  const avatarName = useMemo(
    () =>
      overrideTitle ??
      (displayState ? deriveChannelAvatarName(displayState, currentUserId) : undefined),
    [currentUserId, displayState, overrideTitle],
  );
  const isGroupChannel =
    !!displayState && isGroupChannelState(displayState, currentUserId);

  const displayImage = useMemo(
    () =>
      overrideImage ??
      (displayState ? deriveChannelDisplayImage(displayState, currentUserId) : undefined),
    [currentUserId, displayState, overrideImage],
  );
  const groupChannelDisplayInfo = useMemo(
    () =>
      (displayState && deriveGroupChannelDisplayInfo(displayState, currentUserId)) ??
      emptyGroupInfo,
    [currentUserId, displayState],
  );

  return useMemo(
    () => ({
      avatarName,
      displayImage,
      displayTitle,
      groupChannelDisplayInfo,
      isGroupChannel,
    }),
    [avatarName, displayImage, displayTitle, groupChannelDisplayInfo, isGroupChannel],
  );
};
