import { useMemo } from 'react';
import type { Channel } from 'stream-chat';

import { useChatContext } from '../../../context';
import { useStateStore } from '../../../store';
import {
  channelDisplayStateSelector,
  deriveChannelDisplayImage,
  deriveGroupChannelDisplayInfo,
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
  /** Title to render instead of the channel display name. */
  overrideTitle?: string;
};

/**
 * The title, image and group members a channel preview shows. Derived from the channel's `data`
 * and `members`, so a preview re-renders only when its own channel changes.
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
  const displayImage = useMemo(
    () =>
      overrideImage ??
      (displayState ? deriveChannelDisplayImage(displayState, currentUserId) : undefined),
    [currentUserId, displayState, overrideImage],
  );
  const groupChannelDisplayInfo = useMemo(
    () => (displayState && deriveGroupChannelDisplayInfo(displayState)) ?? emptyGroupInfo,
    [displayState],
  );

  return useMemo(
    () => ({ displayImage, displayTitle, groupChannelDisplayInfo }),
    [displayImage, displayTitle, groupChannelDisplayInfo],
  );
};
