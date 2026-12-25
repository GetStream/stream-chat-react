import { LiveLocationManager } from 'stream-chat';
import { useEffect, useMemo } from 'react';
import type {
  LiveLocationManagerConstructorParameters,
  StreamChat,
  WatchLocation,
} from 'stream-chat';
import { useConnectedUserId } from './useConnectedUserId';

const isMobile = () => /Mobi/i.test(navigator.userAgent);
/** Whether the user agent matches Safari. False without `navigator`. */
export const isSafari = () => {
  if (typeof navigator === 'undefined') return false;
  return /^((?!chrome|android).)*safari/i.test(navigator.userAgent || '');
};

/** Whether the user agent matches Firefox. False without `navigator`. */
export const isFirefox = () => {
  if (typeof navigator === 'undefined') return false;
  return navigator.userAgent?.includes('Firefox');
};

/** Whether the user agent matches Chrome. False without `navigator`. */
export const isChrome = () => {
  if (typeof navigator === 'undefined') return false;
  return navigator.userAgent?.includes('Chrome');
};

const browser = () => {
  if (isChrome()) return 'chrome';
  if (isFirefox()) return 'firefox';
  if (isSafari()) return 'safari';
  return 'other';
};

/**
 * Creates the `LiveLocationManager` that reports the position for the live locations of the user
 * connected to `client`. Returns `null` without a client or a connected user. A new user, `client`,
 * `watchLocation` or `getDeviceId` replaces the manager, so keep both functions referentially stable.
 *
 * After a logout while the WebSocket is already down, the manager keeps watching the position, without
 * sending it, until the next render or until the next login connects. Pass `client: null` on logout to
 * release it at once.
 */
export const useLiveLocationSharingManager = ({
  client,
  getDeviceId,
  watchLocation,
}: Omit<LiveLocationManagerConstructorParameters, 'client' | 'getDeviceId'> & {
  client?: StreamChat | null;
  getDeviceId?: () => string;
}) => {
  const userId = useConnectedUserId(client);

  const manager = useMemo(() => {
    if (!client || !userId) return null;

    const watchLocationOfUser: WatchLocation = (handler) =>
      watchLocation((coords) => {
        if (client.userId === userId) handler(coords);
      });

    return new LiveLocationManager({
      client,
      getDeviceId:
        getDeviceId ??
        (() => `web-${isMobile() ? 'mobile' : 'desktop'}-${browser()}-${userId}`),
      watchLocation: watchLocationOfUser,
    });
  }, [client, getDeviceId, userId, watchLocation]);

  useEffect(() => {
    if (!manager) return;

    // `init` registers the subscriptions synchronously, so the cleanup below releases them even
    // while the load of the active live locations is pending. It never rejects: a failed load is
    // reported in `manager.state.lastQueryError`.
    void manager.init();

    return () => {
      // `unregisterSubscriptions` is ref-counted and releases the WebSocket subscriptions;
      // `dispose` releases the configuration subscription, without which the client's
      // configuration registry keeps every memoized manager alive. StrictMode's cleanup between
      // two mounts of one instance is safe: `init` re-subscribes the configuration if disposed.
      manager.unregisterSubscriptions();
      manager.dispose();
    };
  }, [manager]);

  return manager;
};
