import { useContext, useEffect } from 'react';

import { ChatContext } from '../../../context/ChatContext';
import { holdThreadOpen } from '../openThreads';

export const useHoldThreadOpen = (threadId: string | undefined) => {
  const client = useContext(ChatContext)?.client;

  useEffect(() => {
    if (!client || !threadId) return;
    return holdThreadOpen(client, threadId);
  }, [client, threadId]);
};
