import React, { createContext, useContext } from 'react';
import type { PropsWithChildren } from 'react';

import type { NotificationTargetPanel } from './notificationTarget';

export const HOST_NOTIFICATION_TARGET = Symbol('HostNotificationTarget');

type NotificationTargetContextValue =
  | NotificationTargetPanel
  | typeof HOST_NOTIFICATION_TARGET
  | undefined;

const NotificationTargetContext =
  createContext<NotificationTargetContextValue>(undefined);

export type NotificationTargetProviderProps = PropsWithChildren<{
  /**
   * Panel that notifications emitted inside the subtree target. Omitted, the subtree keeps the
   * panel of the enclosing provider.
   */
  panel?: NotificationTargetPanel;
}>;

/**
 * Names the panel its subtree belongs to, so notifications added inside it with
 * `useNotificationApi` target that panel. The nearest provider wins; `Channel`, `ThreadProvider`,
 * `ThreadList` and a `ChannelList` rendered by `ChannelLists` provide their own. Wrap the subtree
 * of an app-defined panel (e.g. a side panel, registered in `CustomNotificationTargetPanels`) to
 * route its notifications to a `<NotificationList panel='side-panel' />`.
 */
export const NotificationTargetProvider = ({
  children,
  panel,
}: NotificationTargetProviderProps) => {
  const parentPanel = useContext(NotificationTargetContext);

  return (
    <NotificationTargetContext.Provider value={panel ?? parentPanel}>
      {children}
    </NotificationTargetContext.Provider>
  );
};

export const HostNotificationTargetProvider = ({
  children,
  isHost = true,
}: PropsWithChildren<{ isHost?: boolean }>) => {
  const parentValue = useContext(NotificationTargetContext);

  return (
    <NotificationTargetContext.Provider
      value={isHost ? HOST_NOTIFICATION_TARGET : parentValue}
    >
      {children}
    </NotificationTargetContext.Provider>
  );
};

export const useNotificationTargetContext = () => useContext(NotificationTargetContext);
