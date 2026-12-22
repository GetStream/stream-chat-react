import type { Channel, LocalMessage } from 'stream-chat';
import type { AudioPlayerPlugin } from './AudioPlayerPlugin';

export const MESSAGE_PLAYED_MARK_PLUGIN_ID = 'MessagePlayedMarkPlugin';

export const messagePlayedMarkPluginFactory = ({
  channel,
  message,
}: {
  channel: Channel;
  message: LocalMessage;
}): AudioPlayerPlugin => ({
  id: MESSAGE_PLAYED_MARK_PLUGIN_ID,
  onPlaybackStarted: () => {
    channel.markMessagePlayed(message.id).catch(() => undefined);
    return true;
  },
});
