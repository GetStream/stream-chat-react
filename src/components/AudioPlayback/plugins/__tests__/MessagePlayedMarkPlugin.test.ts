import { fromPartial } from '@total-typescript/shoehorn';
import type { Attachment, Channel, LocalMessage } from 'stream-chat';

import type { AudioPlayer } from '../../AudioPlayer';
import {
  defaultHandlePlaybackStarted,
  MESSAGE_PLAYED_MARK_PLUGIN_ID,
  messagePlayedMarkPluginFactory,
} from '../MessagePlayedMarkPlugin';

const attachment = fromPartial<Attachment>({ type: 'voiceRecording' });
const message = fromPartial<LocalMessage>({ id: 'message-1' });
const player = fromPartial<AudioPlayer>({ id: 'player-1' });

const makeChannel = (markMessagePlayed = vi.fn().mockResolvedValue(null)) => ({
  channel: fromPartial<Channel>({ markMessagePlayed }),
  markMessagePlayed,
});

describe('messagePlayedMarkPluginFactory', () => {
  it('marks the message played on the first start by default', () => {
    const { channel, markMessagePlayed } = makeChannel();
    const plugin = messagePlayedMarkPluginFactory({ attachment, channel, message });

    const handled = plugin.onPlaybackStarted?.({ player });

    expect(plugin.id).toBe(MESSAGE_PLAYED_MARK_PLUGIN_ID);
    expect(handled).toBe(true);
    expect(markMessagePlayed).toHaveBeenCalledWith('message-1');
  });

  it('passes the attachment, message and player to handlePlaybackStarted', () => {
    const { channel } = makeChannel();
    const handlePlaybackStarted = vi.fn().mockReturnValue(true);
    const plugin = messagePlayedMarkPluginFactory({
      attachment,
      channel,
      handlePlaybackStarted,
      message,
    });

    plugin.onPlaybackStarted?.({ player });

    expect(handlePlaybackStarted).toHaveBeenCalledWith({
      attachment,
      markPlayed: expect.any(Function),
      message,
      player,
    });
  });

  it('returns whether handlePlaybackStarted handled the start', () => {
    const { channel, markMessagePlayed } = makeChannel();
    const plugin = messagePlayedMarkPluginFactory({
      attachment,
      channel,
      handlePlaybackStarted: () => false,
      message,
    });

    const handled = plugin.onPlaybackStarted?.({ player });

    expect(handled).toBe(false);
    expect(markMessagePlayed).not.toHaveBeenCalled();
  });

  it('marks the message when handlePlaybackStarted calls markPlayed', () => {
    const { channel, markMessagePlayed } = makeChannel();
    const plugin = messagePlayedMarkPluginFactory({
      attachment,
      channel,
      handlePlaybackStarted: ({ markPlayed }) => {
        markPlayed();
        return true;
      },
      message,
    });

    plugin.onPlaybackStarted?.({ player });

    expect(markMessagePlayed).toHaveBeenCalledWith('message-1');
  });

  it('ignores a failed mark', async () => {
    const { channel, markMessagePlayed } = makeChannel(
      vi.fn().mockRejectedValue(new Error('offline')),
    );
    const plugin = messagePlayedMarkPluginFactory({ attachment, channel, message });

    expect(() => plugin.onPlaybackStarted?.({ player })).not.toThrow();
    await expect(markMessagePlayed.mock.results[0].value).rejects.toThrow('offline');
  });
});

describe('defaultHandlePlaybackStarted', () => {
  it('marks the message played and handles the start', () => {
    const markPlayed = vi.fn();

    const handled = defaultHandlePlaybackStarted({
      attachment,
      markPlayed,
      message,
      player,
    });

    expect(markPlayed).toHaveBeenCalledTimes(1);
    expect(handled).toBe(true);
  });
});
