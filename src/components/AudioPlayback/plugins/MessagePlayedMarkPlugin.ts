import type { Attachment, Channel, LocalMessage } from 'stream-chat';
import type { AudioPlayer } from '../AudioPlayer';
import type { AudioPlayerPlugin } from './AudioPlayerPlugin';

export type PlaybackStartedParams = {
  /** The attachment whose audio started playing. */
  attachment: Attachment;
  /**
   * Marks the message played for the current user. The mark belongs to the whole message, so the
   * message's other audio counts as played too. Sends nothing when the channel type has no `played`
   * mark, for the user's own message or for a message the user already marked.
   */
  markPlayed: () => void;
  /** The message the attachment belongs to. */
  message: LocalMessage;
  /** The player that started, for instance to read `secondsElapsed`. */
  player: AudioPlayer;
};

/**
 * Decides what starting a message's audio does. Called as playback advances, after any download
 * and buffering, until it returns `true`; returning `false` asks to be called again on the next
 * progress. A handler that throws is logged and not called again for that player.
 */
export type HandlePlaybackStarted = (params: PlaybackStartedParams) => boolean;

export const MESSAGE_PLAYED_MARK_PLUGIN_ID = 'MessagePlayedMarkPlugin';

export const defaultHandlePlaybackStarted: HandlePlaybackStarted = ({ markPlayed }) => {
  markPlayed();
  return true;
};

export const messagePlayedMarkPluginFactory = ({
  attachment,
  channel,
  handlePlaybackStarted = defaultHandlePlaybackStarted,
  message,
}: {
  attachment: Attachment;
  channel: Channel;
  handlePlaybackStarted?: HandlePlaybackStarted;
  message: LocalMessage;
}): AudioPlayerPlugin => {
  const markPlayed = () => {
    channel.markMessagePlayed(message.id).catch(() => undefined);
  };

  return {
    id: MESSAGE_PLAYED_MARK_PLUGIN_ID,
    onPlaybackStarted: ({ player }) =>
      handlePlaybackStarted({ attachment, markPlayed, message, player }),
  };
};
