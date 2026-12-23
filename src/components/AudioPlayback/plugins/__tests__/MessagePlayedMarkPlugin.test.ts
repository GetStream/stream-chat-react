import { fromPartial } from '@total-typescript/shoehorn';
import type { Channel, LocalMessage } from 'stream-chat';

import type { AudioPlayer } from '../../AudioPlayer';
import {
  MESSAGE_PLAYED_MARK_PLUGIN_ID,
  messagePlayedMarkPluginFactory,
} from '../MessagePlayedMarkPlugin';

const message = fromPartial<LocalMessage>({ id: 'message-1' });
const player = fromPartial<AudioPlayer>({ id: 'player-1' });

const makeChannel = (markMessagePlayed = vi.fn().mockResolvedValue(null)) => ({
  channel: fromPartial<Channel>({ markMessagePlayed }),
  markMessagePlayed,
});

describe('messagePlayedMarkPluginFactory', () => {
  it('marks the message played and handles the first start', () => {
    const { channel, markMessagePlayed } = makeChannel();
    const plugin = messagePlayedMarkPluginFactory({ channel, message });

    const handled = plugin.onPlaybackStarted?.({ player });

    expect(plugin.id).toBe(MESSAGE_PLAYED_MARK_PLUGIN_ID);
    expect(handled).toBe(true);
    expect(markMessagePlayed).toHaveBeenCalledWith('message-1');
  });

  it('ignores a failed mark', async () => {
    const { channel, markMessagePlayed } = makeChannel(
      vi.fn().mockRejectedValue(new Error('offline')),
    );
    const plugin = messagePlayedMarkPluginFactory({ channel, message });

    expect(() => plugin.onPlaybackStarted?.({ player })).not.toThrow();
    await expect(markMessagePlayed.mock.results[0].value).rejects.toThrow('offline');
  });
});
