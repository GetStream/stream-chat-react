import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getTestClient,
  getTestClientWithUser,
  setWSConnectionStatus,
} from '../../../../mock-builders';
import { useLiveLocationSharingManager } from '../useLiveLocationSharingManager';

import { msToNs, StableWSConnection } from 'stream-chat';
import type { SharedLocationResponseData, StreamChat, WatchLocation } from 'stream-chat';

// The cleanup has to run both teardowns (`unregisterSubscriptions` for the WebSocket subscriptions,
// `dispose` for the configuration subscription) and stay correct under StrictMode, which runs
// mount -> cleanup -> mount against one memoized instance, and while the load of the active live
// locations is still pending.

const generateActiveShare = (userId: string): SharedLocationResponseData => ({
  channel_cid: 'messaging:location',
  created_at: msToNs(Date.now()),
  created_by_device_id: 'device',
  end_at: msToNs(Date.now() + 60 * 60 * 1000),
  latitude: 1,
  longitude: 1,
  message_id: `share-${userId}`,
  updated_at: msToNs(Date.now()),
  user_id: userId,
});

describe('useLiveLocationSharingManager', () => {
  let client: StreamChat;

  beforeEach(async () => {
    client = await getTestClientWithUser({ id: 'location-user' });
    vi.spyOn(client, 'getUserLiveLocations').mockResolvedValue({
      active_live_locations: [],
      duration: '',
    } as never);
  });

  const watchLocation = () => () => undefined;

  it('disposes the configuration subscription on unmount', async () => {
    const { result, unmount } = renderHook(() =>
      useLiveLocationSharingManager({ client, watchLocation }),
    );
    const manager = result.current!;
    await waitFor(() => expect(manager.hasSubscriptions).toBe(true));

    unmount();

    client.config.set({ liveLocationManager: { minUpdateThrottleMs: 7000 } });

    expect(manager.config.minUpdateThrottleMs).not.toBe(7000);
    expect(manager.hasSubscriptions).toBe(false);
  });

  it('keeps the manager configurable across a StrictMode remount', async () => {
    const { result } = renderHook(
      () => useLiveLocationSharingManager({ client, watchLocation }),
      { reactStrictMode: true },
    );
    const manager = result.current!;

    // The cleanup's `dispose` already fired once against the instance still in use; the second
    // mount's `init` restores the subscription.
    await waitFor(() => expect(manager.hasSubscriptions).toBe(true));

    client.config.set({ liveLocationManager: { minUpdateThrottleMs: 7000 } });

    expect(manager.config.minUpdateThrottleMs).toBe(7000);
  });

  describe('while the active live locations load', () => {
    beforeEach(() => {
      vi.spyOn(client, 'getUserLiveLocations').mockReturnValue(new Promise(() => null));
    });

    it('leaves no subscriptions when unmounted before the load resolves', () => {
      const { result, unmount } = renderHook(() =>
        useLiveLocationSharingManager({ client, watchLocation }),
      );
      const manager = result.current!;
      expect(manager.hasSubscriptions).toBe(true);

      unmount();

      expect(manager.hasSubscriptions).toBe(false);
    });

    it('registers once under StrictMode and leaves no subscriptions on unmount', () => {
      const { result, unmount } = renderHook(
        () => useLiveLocationSharingManager({ client, watchLocation }),
        { reactStrictMode: true },
      );
      const manager = result.current!;
      expect(manager.hasSubscriptions).toBe(true);

      unmount();

      expect(manager.hasSubscriptions).toBe(false);
    });
  });

  it('keeps the subscriptions when the load of the active live locations fails', async () => {
    const error = new Error('location sharing is not enabled for this app');
    vi.spyOn(client, 'getUserLiveLocations').mockRejectedValue(error);
    const { result, unmount } = renderHook(() =>
      useLiveLocationSharingManager({ client, watchLocation }),
    );
    const manager = result.current!;

    await waitFor(() =>
      expect(manager.state.getLatestValue().lastQueryError).toBe(error),
    );
    expect(manager.hasSubscriptions).toBe(true);

    unmount();

    expect(manager.hasSubscriptions).toBe(false);
  });

  describe('connected user', () => {
    const ANN = 'ann';
    const BOB = 'bob';
    const activeShares: Record<string, SharedLocationResponseData[]> = {
      [ANN]: [generateActiveShare(ANN)],
      [BOB]: [generateActiveShare(BOB)],
    };

    const mockLocationRequests = (client: StreamChat) => {
      vi.spyOn(client, 'getUserLiveLocations').mockImplementation(
        () =>
          Promise.resolve({
            active_live_locations: activeShares[client.userId ?? ''] ?? [],
            duration: '',
          }) as never,
      );
      return vi.spyOn(client, 'updateLiveLocation').mockResolvedValue({} as never);
    };

    const createLocationWatcher = () => {
      const handlers = new Set<Parameters<WatchLocation>[0]>();
      const watchLocation: WatchLocation = (handler) => {
        handlers.add(handler);
        return () => handlers.delete(handler);
      };
      const reportPosition = (latitude: number) =>
        act(async () => {
          handlers.forEach((handler) => handler({ latitude, longitude: latitude }));
          await Promise.resolve();
        });
      return { handlers, reportPosition, watchLocation };
    };

    const connect = (client: StreamChat, id: string) =>
      act(async () => {
        await client.connectUser({ id }, 'token');
      });

    const attachHealthySocket = (client: StreamChat) => {
      const socket = new StableWSConnection({ wsConnection: client.wsConnection });
      client.wsConnection.connection = socket;
      socket['_setHealth'](true);
    };

    const logOut = (client: StreamChat) =>
      act(async () => {
        attachHealthySocket(client);
        await client.disconnectUser();
      });

    const startConnecting = (client: StreamChat, id: string) => {
      vi.mocked(client.connectUser).mockRestore();
      vi.mocked(client.openConnection).mockReturnValue(new Promise(() => undefined));
      void client.connectUser({ id }, 'token');
    };

    const setup = (client: StreamChat) => {
      const updateLiveLocation = mockLocationRequests(client);
      const watcher = createLocationWatcher();
      const onRender = vi.fn();
      const hook = renderHook(() => {
        onRender();
        return useLiveLocationSharingManager({
          client,
          watchLocation: watcher.watchLocation,
        });
      });
      return { ...hook, ...watcher, onRender, updateLiveLocation };
    };

    it('returns null while no user is connected', () => {
      const { result } = setup(getTestClient());

      expect(result.current).toBeNull();
    });

    it('creates the manager when a user connects after the first render', async () => {
      const client = getTestClient();
      const { handlers, result } = setup(client);
      expect(result.current).toBeNull();

      await connect(client, ANN);

      expect(result.current?.deviceId).toContain(ANN);
      await waitFor(() => expect(result.current?.messages.has('share-ann')).toBe(true));
      expect(handlers.size).toBe(1);
    });

    it('releases the manager and stops watching the position on logout', async () => {
      const client = await getTestClientWithUser({ id: ANN });
      const { handlers, result } = setup(client);
      const manager = result.current!;
      await waitFor(() => expect(handlers.size).toBe(1));

      await logOut(client);

      expect(result.current).toBeNull();
      expect(manager.hasSubscriptions).toBe(false);
      expect(handlers.size).toBe(0);
      client.config.set({ liveLocationManager: { minUpdateThrottleMs: 7000 } });
      expect(manager.config.minUpdateThrottleMs).not.toBe(7000);
    });

    it("updates only the next user's shares after a user switch", async () => {
      const client = await getTestClientWithUser({ id: ANN });
      const { handlers, reportPosition, result, updateLiveLocation } = setup(client);
      const annsManager = result.current!;
      await waitFor(() => expect(handlers.size).toBe(1));
      await reportPosition(5);
      expect(updateLiveLocation).toHaveBeenLastCalledWith(
        expect.objectContaining({ message_id: 'share-ann' }),
      );
      updateLiveLocation.mockClear();

      await logOut(client);
      await connect(client, BOB);
      const bobsManager = result.current!;
      await waitFor(() => expect(handlers.size).toBe(1));
      await reportPosition(6);

      expect(bobsManager).not.toBe(annsManager);
      expect(bobsManager.deviceId).toContain(BOB);
      expect([...bobsManager.messages.keys()]).toEqual(['share-bob']);
      expect(updateLiveLocation).toHaveBeenCalledTimes(1);
      expect(updateLiveLocation).toHaveBeenCalledWith({
        latitude: 6,
        longitude: 6,
        message_id: 'share-bob',
      });
    });

    it('keeps the manager without re-rendering while the socket drops and recovers', async () => {
      const client = await getTestClientWithUser({ id: ANN });
      const { handlers, onRender, result } = setup(client);
      const manager = result.current;
      await waitFor(() => expect(handlers.size).toBe(1));
      onRender.mockClear();

      act(() => setWSConnectionStatus(client, false));
      act(() => setWSConnectionStatus(client, true));

      expect(result.current).toBe(manager);
      expect(manager?.hasSubscriptions).toBe(true);
      expect(handlers.size).toBe(1);
      expect(onRender).not.toHaveBeenCalled();
    });

    it('releases the manager on the next render after a logout while already offline', async () => {
      const client = await getTestClientWithUser({ id: ANN });
      const { handlers, rerender, result } = setup(client);
      await waitFor(() => expect(handlers.size).toBe(1));
      act(() => setWSConnectionStatus(client, false));

      await act(async () => {
        await client.disconnectUser();
      });
      rerender();

      expect(result.current).toBeNull();
      expect(handlers.size).toBe(0);
    });

    it("sends no update for the previous user's shares while the next login connects", async () => {
      const client = await getTestClientWithUser({ id: ANN });
      const { handlers, reportPosition, updateLiveLocation } = setup(client);
      await waitFor(() => expect(handlers.size).toBe(1));
      act(() => setWSConnectionStatus(client, false));
      await act(async () => {
        await client.disconnectUser();
      });

      await reportPosition(5);
      startConnecting(client, BOB);
      await reportPosition(6);

      expect(client.userId).toBe(BOB);
      expect(updateLiveLocation).not.toHaveBeenCalled();
    });

    it('replaces the manager when another user connects after an offline logout', async () => {
      const client = await getTestClientWithUser({ id: ANN });
      const { handlers, result } = setup(client);
      await waitFor(() => expect(handlers.size).toBe(1));
      act(() => setWSConnectionStatus(client, false));
      await act(async () => {
        await client.disconnectUser();
      });

      await connect(client, BOB);

      await waitFor(() =>
        expect([...result.current!.messages.keys()]).toEqual(['share-bob']),
      );
      expect(handlers.size).toBe(1);
    });
  });
});
