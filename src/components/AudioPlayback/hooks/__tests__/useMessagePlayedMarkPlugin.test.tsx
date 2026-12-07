import React from 'react';
import { renderHook } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import type { Attachment, Channel, LocalMessage } from 'stream-chat';

import { ChannelInstanceProvider, ChatProvider } from '../../../../context';
import type { ChatContextValue } from '../../../../context';
import { mockChatContext } from '../../../../mock-builders';
import type { AudioPlayer } from '../../AudioPlayer';
import type { AudioPlayerPlugin } from '../../plugins';
import { MESSAGE_PLAYED_MARK_PLUGIN_ID } from '../../plugins/MessagePlayedMarkPlugin';
import { useMessagePlayedMarkPlugin } from '../useMessagePlayedMarkPlugin';

const attachment = fromPartial<Attachment>({ type: 'voiceRecording' });
const otherUsersMessage = fromPartial<LocalMessage>({
  id: 'message-1',
  user: { id: 'other-user' },
});

const makeAudioPlayer = () => {
  let plugins: AudioPlayerPlugin[] = [];
  const audioPlayer = fromPartial<AudioPlayer>({
    id: 'player-1',
    setPlugins: (setter: (current: AudioPlayerPlugin[]) => AudioPlayerPlugin[]) => {
      plugins = setter(plugins);
    },
  });
  const getMarkPlugin = () =>
    plugins.find(({ id }) => id === MESSAGE_PLAYED_MARK_PLUGIN_ID);
  return { audioPlayer, getMarkPlugin };
};

const makeChannel = () => {
  const markMessagePlayed = vi.fn().mockResolvedValue(null);
  return { channel: fromPartial<Channel>({ markMessagePlayed }), markMessagePlayed };
};

const renderPluginHook = ({
  audioPlayer,
  channel,
  chatContext = {},
  message,
}: {
  audioPlayer?: AudioPlayer;
  channel?: Channel;
  chatContext?: Partial<ChatContextValue>;
  message?: LocalMessage;
}) => {
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <ChatProvider value={mockChatContext(chatContext)}>
      <ChannelInstanceProvider value={{ channel }}>{children}</ChannelInstanceProvider>
    </ChatProvider>
  );
  return renderHook(
    () => useMessagePlayedMarkPlugin({ attachment, audioPlayer, message }),
    { wrapper },
  );
};

describe('useMessagePlayedMarkPlugin', () => {
  it('adds a plugin that marks the message played when playback starts', () => {
    const { audioPlayer, getMarkPlugin } = makeAudioPlayer();
    const { channel, markMessagePlayed } = makeChannel();

    renderPluginHook({ audioPlayer, channel, message: otherUsersMessage });
    const handled = getMarkPlugin()?.onPlaybackStarted?.({ player: audioPlayer });

    expect(handled).toBe(true);
    expect(markMessagePlayed).toHaveBeenCalledWith('message-1');
  });

  it('adds no plugin outside a message', () => {
    const { audioPlayer, getMarkPlugin } = makeAudioPlayer();
    const { channel } = makeChannel();

    renderPluginHook({ audioPlayer, channel });

    expect(getMarkPlugin()).toBeUndefined();
  });

  it('adds no plugin outside a channel', () => {
    const { audioPlayer, getMarkPlugin } = makeAudioPlayer();

    renderPluginHook({ audioPlayer, message: otherUsersMessage });

    expect(getMarkPlugin()).toBeUndefined();
  });

  it("hands the start to the app's handlePlaybackStarted", () => {
    const { audioPlayer, getMarkPlugin } = makeAudioPlayer();
    const { channel, markMessagePlayed } = makeChannel();
    const handlePlaybackStarted = vi.fn().mockReturnValue(false);

    renderPluginHook({
      audioPlayer,
      channel,
      chatContext: { handlePlaybackStarted },
      message: otherUsersMessage,
    });
    const handled = getMarkPlugin()?.onPlaybackStarted?.({ player: audioPlayer });

    expect(handled).toBe(false);
    expect(handlePlaybackStarted).toHaveBeenCalledWith(
      expect.objectContaining({
        attachment,
        message: otherUsersMessage,
        player: audioPlayer,
      }),
    );
    expect(markMessagePlayed).not.toHaveBeenCalled();
  });
});
