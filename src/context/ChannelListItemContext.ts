import React, { useContext } from 'react';
import type { Channel } from 'stream-chat';

export const ChannelListItemContext = React.createContext<
  { channel: Channel } | undefined
>(undefined);

/** Whether the caller is rendered within a channel-list row (`ChannelListItem`). */
export const useIsWithinChannelListItem = () =>
  useContext(ChannelListItemContext) !== undefined;
