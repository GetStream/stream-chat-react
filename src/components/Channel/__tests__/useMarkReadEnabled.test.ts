import { act, renderHook } from '@testing-library/react';
import type { Channel, ChannelResponse } from 'stream-chat';

import { useMarkReadEnabled } from '../hooks/useMarkReadEnabled';
import { generateUser, getTestClientWithUser } from '../../../mock-builders';

// `mark-read` is not in the generated `ChannelOwnCapability` union yet.
const asOwnCapabilities = (ownCapabilities: string[] | undefined) =>
  ownCapabilities as ChannelResponse['own_capabilities'];

const setOwnCapabilities = (channel: Channel, ownCapabilities: string[] | undefined) =>
  act(() => {
    channel.data = {
      ...channel.data,
      own_capabilities: asOwnCapabilities(ownCapabilities),
    };
  });

const setReadEventsEnabled = (channel: Channel, enabled: boolean) =>
  act(() => {
    channel.configState.partialNext({
      readEvents: { ...channel.config.readEvents, enabled },
    });
  });

const renderUseMarkReadEnabled = async (ownCapabilities?: string[]) => {
  const client = await getTestClientWithUser(generateUser());
  const channel = client.channel('messaging', 'mark-read-enabled');
  channel.data = {
    ...channel.data,
    own_capabilities: asOwnCapabilities(ownCapabilities),
  };
  const { result } = renderHook(() => useMarkReadEnabled(channel));
  return { channel, result };
};

describe('useMarkReadEnabled', () => {
  it('is true with read events on and the mark-read capability', async () => {
    const { result } = await renderUseMarkReadEnabled(['read-events', 'mark-read']);
    expect(result.current).toBe(true);
  });

  it('is true while the own capabilities are not loaded', async () => {
    const { result } = await renderUseMarkReadEnabled(undefined);
    expect(result.current).toBe(true);
  });

  it('is false without the mark-read capability', async () => {
    const { result } = await renderUseMarkReadEnabled(['read-events']);
    expect(result.current).toBe(false);
  });

  it('follows the mark-read capability being granted and revoked', async () => {
    const { channel, result } = await renderUseMarkReadEnabled(['read-events']);

    await setOwnCapabilities(channel, ['read-events', 'mark-read']);
    expect(result.current).toBe(true);

    await setOwnCapabilities(channel, ['read-events']);
    expect(result.current).toBe(false);
  });

  it('turns false once the own capabilities load without mark-read', async () => {
    const { channel, result } = await renderUseMarkReadEnabled(undefined);

    // An empty list keeps the `ownCapabilities` state as it was before the capabilities loaded.
    await setOwnCapabilities(channel, []);
    expect(result.current).toBe(false);
  });

  it('follows read events being switched off and on in the channel config', async () => {
    const { channel, result } = await renderUseMarkReadEnabled([
      'read-events',
      'mark-read',
    ]);

    await setReadEventsEnabled(channel, false);
    expect(result.current).toBe(false);

    await setReadEventsEnabled(channel, true);
    expect(result.current).toBe(true);
  });
});
