import { useEffect } from 'react';
import type { LocalMessage } from 'stream-chat';

import { useContextChannel } from '../../../context/useContextChannel';
import type { AudioPlayer } from '../AudioPlayer';
import { messagePlayedMarkPluginFactory } from '../plugins/MessagePlayedMarkPlugin';

export const useMessagePlayedMarkPlugin = ({
  audioPlayer,
  message,
}: {
  audioPlayer?: AudioPlayer;
  message?: LocalMessage;
}) => {
  const channel = useContextChannel();

  useEffect(() => {
    if (!audioPlayer || !channel || !message) return;

    const plugin = messagePlayedMarkPluginFactory({ channel, message });
    audioPlayer.setPlugins((currentPlugins) => [
      ...currentPlugins.filter(({ id }) => id !== plugin.id),
      plugin,
    ]);
  }, [audioPlayer, channel, message]);
};
