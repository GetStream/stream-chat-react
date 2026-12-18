import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CORE_NOTIFICATION_TYPE } from 'stream-chat';

import { Channel } from '../../Channel';
import { Chat } from '../../Chat';
import { initClientWithChannels } from '../../../mock-builders';
import { ShareLocationDialog } from '../ShareLocationDialog';

const POSITION = { coords: { latitude: 1, longitude: 10 } };

const originalGeolocation = navigator.geolocation;

describe('ShareLocationDialog notifications', () => {
  beforeEach(() => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        clearWatch: vi.fn(),
        getCurrentPosition: vi.fn(),
        watchPosition: vi.fn((onSuccess: (position: typeof POSITION) => void) => {
          onSuccess(POSITION);
          return 1;
        }),
      },
    });
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: originalGeolocation,
    });
    vi.restoreAllMocks();
  });

  it('publishes only the composer notification and leaves no location to send when sharing fails', async () => {
    const {
      channels: [channel],
      client,
    } = await initClientWithChannels({
      channelsData: [{ channel: { config: { shared_locations: true } } }],
      customUser: { id: 'user-id' },
    });
    vi.spyOn(channel, 'sendSharedLocation').mockRejectedValueOnce(new Error('boom'));
    const close = vi.fn();

    await act(() => {
      render(
        <Chat client={client}>
          <Channel channel={channel}>
            <ShareLocationDialog close={close} />
          </Channel>
        </Chat>,
      );
    });
    await act(async () => {
      await fireEvent.click(screen.getByText('Share'));
    });

    const notificationTypes = client.notifications.notifications.map(
      (notification) => notification.type,
    );
    expect(channel.sendSharedLocation).toHaveBeenCalledTimes(1);
    expect(notificationTypes).toEqual([CORE_NOTIFICATION_TYPE.locationCreateFailed]);
    expect(channel.messageComposer.locationComposer.validLocation).toBeNull();
    expect(close).toHaveBeenCalledTimes(1);
  });
});
