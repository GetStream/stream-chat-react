import type { Channel, ChannelConfig, ChannelStateData } from 'stream-chat';

import { useStateStore } from '../../../store';

const selectInitializedAndCapabilities = ({
  initialized,
  ownCapabilities,
}: Pick<ChannelStateData, 'initialized' | 'ownCapabilities'>) => ({
  initialized,
  ownCapabilities,
});

const selectIsEnabledByConfig = ({ scheduledMessages }: ChannelConfig) => ({
  isEnabledByConfig: scheduledMessages.enabled,
});

export const useChannelScheduledMessagesAvailability = (channel?: Channel) => {
  const { initialized = false } =
    useStateStore(channel?.state, selectInitializedAndCapabilities) ?? {};
  const { isEnabledByConfig = false } =
    useStateStore(channel?.configState, selectIsEnabledByConfig) ?? {};

  const isUnavailable =
    !!channel &&
    (!isEnabledByConfig || (initialized && !channel.scheduledMessagesEnabled));
  const availability = { initialized, isUnavailable };
  return availability;
};
