import { useCallback } from 'react';
import type { StreamChat } from 'stream-chat';
import { useSyncExternalStore } from 'use-sync-external-store/shim';

const noop = () => undefined;

/**
 * The id of the user connected to `client`. The client has no store for its user, so this follows
 * the WebSocket status. A logout while the socket is already down does not change that status: it is
 * picked up on the next render, or once the next login connects.
 */
export const useConnectedUserId = (client?: StreamChat | null) => {
  const subscribe = useCallback(
    (onStoreChange: () => void) =>
      client?.wsConnection.state.subscribe(onStoreChange) ?? noop,
    [client],
  );
  const getSnapshot = useCallback(() => client?.userId, [client]);

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
};
