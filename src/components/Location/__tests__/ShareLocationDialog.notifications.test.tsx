import React, { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import { CORE_NOTIFICATION_TYPE } from 'stream-chat';

import { Channel } from '../../Channel';
import { Chat } from '../../Chat';
import { initClientWithChannels } from '../../../mock-builders';
import { ShareLocationDialog } from '../ShareLocationDialog';

const POSITION = { coords: { latitude: 1, longitude: 10 } };

const originalGeolocation = navigator.geolocation;

type Dialog = 'location' | 'poll';

const SharedDialogSlot = () => {
  const [openDialog, setOpenDialog] = useState<Dialog | undefined>('location');
  return (
    <>
      <button onClick={() => setOpenDialog('location')}>Open location</button>
      <button onClick={() => setOpenDialog('poll')}>Open poll</button>
      {openDialog === 'location' && (
        <ShareLocationDialog close={() => setOpenDialog(undefined)} />
      )}
      {openDialog === 'poll' && <div data-testid='poll-dialog' />}
    </>
  );
};

const click = (text: string) =>
  act(async () => {
    await fireEvent.click(screen.getByText(text));
  });

const setup = async () => {
  const {
    channels: [channel],
    client,
  } = await initClientWithChannels({
    channelsData: [{ channel: { config: { shared_locations: true } } }],
    customUser: { id: 'user-id' },
  });

  const pendingShares: { reject: (error: Error) => void; resolve: () => void }[] = [];
  vi.spyOn(channel, 'sendSharedLocation').mockImplementation(
    () =>
      new Promise((resolve, reject) => {
        pendingShares.push({ reject, resolve: () => resolve(fromPartial({})) });
      }),
  );

  await act(() => {
    render(
      <Chat client={client}>
        <Channel channel={channel}>
          <SharedDialogSlot />
        </Channel>
      </Chat>,
    );
  });

  return {
    channel,
    failShare: (index = 0) =>
      act(async () => {
        await pendingShares[index].reject(new Error('boom'));
      }),
    locationComposer: channel.messageComposer.locationComposer,
    notificationTypes: () => client.notifications.notifications.map(({ type }) => type),
    succeedShare: (index = 0) =>
      act(async () => {
        await pendingShares[index].resolve();
      }),
  };
};

const locationDialog = () => screen.queryByTestId('share-location-dialog');
const pollDialog = () => screen.queryByTestId('poll-dialog');

describe('ShareLocationDialog share result', () => {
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

  it('closes the dialog and clears the location once shared', async () => {
    const { channel, locationComposer, notificationTypes, succeedShare } = await setup();
    await click('Share');
    expect(locationDialog()).toBeInTheDocument();

    await succeedShare();

    expect(channel.sendSharedLocation).toHaveBeenCalledTimes(1);
    expect(notificationTypes()).toEqual([]);
    expect(locationComposer.validLocation).toBeNull();
    expect(locationDialog()).not.toBeInTheDocument();
  });

  it('publishes only the composer notification, closes the dialog and leaves no location to send when sharing fails', async () => {
    const { channel, failShare, locationComposer, notificationTypes } = await setup();
    await click('Share');
    expect(locationDialog()).toBeInTheDocument();

    await failShare();

    expect(channel.sendSharedLocation).toHaveBeenCalledTimes(1);
    expect(notificationTypes()).toEqual([CORE_NOTIFICATION_TYPE.locationCreateFailed]);
    expect(locationComposer.validLocation).toBeNull();
    expect(locationDialog()).not.toBeInTheDocument();
  });

  it('leaves no location to send when a share fails after its dialog closed without Cancel', async () => {
    const { failShare, locationComposer } = await setup();
    await click('Share');
    await click('Open poll');
    expect(locationComposer.validLocation).not.toBeNull();

    await failShare();

    expect(locationComposer.validLocation).toBeNull();
  });

  it.each(['failShare', 'succeedShare'] as const)(
    'keeps a dialog opened after a cancelled share open on a late %s',
    async (settle) => {
      const share = await setup();
      await click('Share');
      await click('Cancel');
      await click('Open poll');

      await share[settle]();

      expect(pollDialog()).toBeInTheDocument();
    },
  );

  it.each(['failShare', 'succeedShare'] as const)(
    'keeps a reopened location dialog open on a late %s',
    async (settle) => {
      const share = await setup();
      await click('Share');
      await click('Cancel');
      await click('Open location');

      await share[settle]();

      expect(locationDialog()).toBeInTheDocument();
    },
  );

  it('keeps a location attached after a cancelled share when that share fails', async () => {
    const { failShare, locationComposer, notificationTypes } = await setup();
    await click('Share');
    await click('Cancel');
    await click('Open location');
    await click('Attach');
    const attachedLocation = locationComposer.location;

    await failShare();

    expect(notificationTypes()).toEqual([CORE_NOTIFICATION_TYPE.locationCreateFailed]);
    expect(locationComposer.location).toBe(attachedLocation);
    expect(locationComposer.validLocation).not.toBeNull();
  });

  it('leaves the dialog and the location to the newer of two shares', async () => {
    const { failShare, locationComposer } = await setup();
    await click('Share');
    await click('Share');

    await failShare(0);
    expect(locationDialog()).toBeInTheDocument();
    expect(locationComposer.validLocation).not.toBeNull();

    await failShare(1);
    expect(locationDialog()).not.toBeInTheDocument();
    expect(locationComposer.validLocation).toBeNull();
  });
});
