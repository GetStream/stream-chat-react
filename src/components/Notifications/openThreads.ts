import { StateStore } from '@stream-io/state-store';
import type { StreamChat } from 'stream-chat';

export type OpenThreadsState = { openThreadIds: string[] };

const openThreadsByClient = new WeakMap<StreamChat, StateStore<OpenThreadsState>>();

export const getOpenThreads = (client: StreamChat) => {
  const openThreads =
    openThreadsByClient.get(client) ??
    new StateStore<OpenThreadsState>({ openThreadIds: [] });
  openThreadsByClient.set(client, openThreads);

  return openThreads;
};

export const holdThreadOpen = (client: StreamChat, threadId: string) => {
  const openThreads = getOpenThreads(client);
  openThreads.next(({ openThreadIds }) => ({
    openThreadIds: [...openThreadIds, threadId],
  }));

  const releaseThread = () => {
    openThreads.next(({ openThreadIds }) => {
      const releasedIndex = openThreadIds.indexOf(threadId);
      return {
        openThreadIds: openThreadIds.filter((_, index) => index !== releasedIndex),
      };
    });
  };

  return releaseThread;
};
