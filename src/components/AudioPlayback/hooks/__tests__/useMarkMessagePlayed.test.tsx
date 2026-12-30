import type React from 'react';
import { renderHook } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import type { Channel } from 'stream-chat';

import { ChannelInstanceProvider } from '../../../../context';
import { useMarkMessagePlayed } from '../useMarkMessagePlayed';

const renderWithChannel = (
  initialProps: { hasStartedPlayback: boolean; messageId?: string },
  channel?: Channel,
) => {
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <ChannelInstanceProvider value={{ channel }}>{children}</ChannelInstanceProvider>
  );
  return renderHook((props) => useMarkMessagePlayed(props), { initialProps, wrapper });
};

const makeChannel = () => {
  const markMessagePlayed = vi.fn().mockResolvedValue(null);
  return { channel: fromPartial<Channel>({ markMessagePlayed }), markMessagePlayed };
};

describe('useMarkMessagePlayed', () => {
  it('does not mark the message before playback starts', () => {
    const { channel, markMessagePlayed } = makeChannel();

    renderWithChannel({ hasStartedPlayback: false, messageId: 'message-1' }, channel);

    expect(markMessagePlayed).not.toHaveBeenCalled();
  });

  it('marks the message once playback starts', () => {
    const { channel, markMessagePlayed } = makeChannel();
    const { rerender } = renderWithChannel(
      { hasStartedPlayback: false, messageId: 'message-1' },
      channel,
    );

    rerender({ hasStartedPlayback: true, messageId: 'message-1' });

    expect(markMessagePlayed).toHaveBeenCalledTimes(1);
    expect(markMessagePlayed).toHaveBeenCalledWith('message-1');
  });

  it('does not mark the message again on a re-render', () => {
    const { channel, markMessagePlayed } = makeChannel();
    const { rerender } = renderWithChannel(
      { hasStartedPlayback: true, messageId: 'message-1' },
      channel,
    );

    rerender({ hasStartedPlayback: true, messageId: 'message-1' });

    expect(markMessagePlayed).toHaveBeenCalledTimes(1);
  });

  it('marks a new message once its ID arrives while playback has started', () => {
    const { channel, markMessagePlayed } = makeChannel();
    const { rerender } = renderWithChannel(
      { hasStartedPlayback: true, messageId: 'message-1' },
      channel,
    );

    rerender({ hasStartedPlayback: true, messageId: 'message-2' });

    expect(markMessagePlayed.mock.calls).toEqual([['message-1'], ['message-2']]);
  });

  it('sends nothing without a message ID', () => {
    const { channel, markMessagePlayed } = makeChannel();

    renderWithChannel({ hasStartedPlayback: true }, channel);

    expect(markMessagePlayed).not.toHaveBeenCalled();
  });

  it('does not throw outside a channel', () => {
    expect(() =>
      renderWithChannel({ hasStartedPlayback: true, messageId: 'message-1' }),
    ).not.toThrow();
  });
});
