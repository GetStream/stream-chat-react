import { useEffect } from 'react';
import type { Attachment, LocalMessage } from 'stream-chat';

import { useChatContext } from '../../../context/ChatContext';
import { useContextChannel } from '../../../context/useContextChannel';
import { useStableCallback } from '../../../utils/useStableCallback';
import type { AudioPlayer } from '../AudioPlayer';
import type { PlaybackStartedParams } from '../plugins/MessagePlayedMarkPlugin';
import {
  defaultHandlePlaybackStarted,
  messagePlayedMarkPluginFactory,
} from '../plugins/MessagePlayedMarkPlugin';

export const useMessagePlayedMarkPlugin = ({
  attachment,
  audioPlayer,
  message,
}: {
  attachment: Attachment;
  audioPlayer?: AudioPlayer;
  message?: LocalMessage;
}) => {
  const { handlePlaybackStarted = defaultHandlePlaybackStarted } = useChatContext();
  const channel = useContextChannel();

  const handleStart = useStableCallback((params: PlaybackStartedParams) =>
    handlePlaybackStarted(params),
  );

  useEffect(() => {
    if (!audioPlayer || !channel || !message) return;

    const plugin = messagePlayedMarkPluginFactory({
      attachment,
      channel,
      handlePlaybackStarted: handleStart,
      message,
    });
    audioPlayer.setPlugins((currentPlugins) => [
      ...currentPlugins.filter(({ id }) => id !== plugin.id),
      plugin,
    ]);
  }, [attachment, audioPlayer, channel, handleStart, message]);
};
