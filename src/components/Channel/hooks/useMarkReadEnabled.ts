import type { Channel, ChannelConfig, ChannelStateData } from 'stream-chat';
import { useStateStore } from '../../../store';

const readEventsEnabledSelector = ({ readEvents }: ChannelConfig) => ({
  readEventsEnabled: readEvents.enabled,
});

const ownCapabilitiesSelector = ({ data, ownCapabilities }: ChannelStateData) => ({
  ownCapabilities,
  // `ownCapabilities` is empty both before the capabilities load and when there are none.
  ownCapabilitiesLoaded: Array.isArray(data?.own_capabilities),
});

/**
 * The reactive `channel.markReadEnabled`: whether the current user has own read state in the
 * channel. Re-renders when `readEvents.enabled` or the own capabilities change.
 */
export const useMarkReadEnabled = (channel: Channel) => {
  useStateStore(channel.configState, readEventsEnabledSelector);
  useStateStore(channel.state, ownCapabilitiesSelector);
  return channel.markReadEnabled;
};
