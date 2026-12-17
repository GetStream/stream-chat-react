import React, { createContext, useContext } from 'react';

import type { PropsWithChildren } from 'react';
import type { Thread } from 'stream-chat';

import { HostNotificationTargetProvider } from '../Notifications/NotificationTargetContext';

export type ThreadContextValue = Thread | undefined;

export const ThreadContext = createContext<ThreadContextValue>(undefined);

export const useThreadContext = () => useContext(ThreadContext);

export const ThreadProvider = ({
  children,
  thread,
}: PropsWithChildren<{ thread?: Thread }>) => (
  <ThreadContext.Provider value={thread}>
    <HostNotificationTargetProvider isHost={!!thread}>
      {children}
    </HostNotificationTargetProvider>
  </ThreadContext.Provider>
);
