import { useEffect } from 'react';

import { useContextChannel } from '../../../context/useContextChannel';
import { useStableCallback } from '../../../utils/useStableCallback';

export type UseMarkMessagePlayedParams = {
  /**
   * Whether playback of `messageId` has advanced, past any download and buffering. Set it back to
   * `false` when the player moves to another message, or that message is marked at once.
   */
  hasStartedPlayback: boolean;
  /** The ID of the played message. */
  messageId?: string;
};

/**
 * Marks a message played once its media has started playing, for a custom player that does not use
 * the SDK's audio players, which mark the message themselves on the first playback progress. The
 * mark belongs to the whole message, whichever of its media was played. Sends nothing when
 * the channel type has no `played` mark, for the user's own message or for a message the user
 * already marked.
 */
export const useMarkMessagePlayed = ({
  hasStartedPlayback,
  messageId,
}: UseMarkMessagePlayedParams) => {
  const channel = useContextChannel();

  const markPlayed = useStableCallback(() => {
    if (!channel || !messageId) return;
    channel.markMessagePlayed(messageId).catch(() => undefined);
  });

  useEffect(() => {
    if (hasStartedPlayback) markPlayed();
  }, [hasStartedPlayback, markPlayed, messageId]);
};
