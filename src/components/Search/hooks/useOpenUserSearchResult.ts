import { useCallback } from 'react';
import type { Channel, UserResponse } from 'stream-chat';

import {
  useChatContext,
  useTranslationContext,
  useWorkspaceNavigation,
} from '../../../context';
import type { WorkspaceNavigationTriggerEvent } from '../../../context';
import { useSearchContext } from '../SearchContext';
import { directMessageExists, prepareNewDirectMessage } from '../utils';
import { reportSearchResultLoadFailed } from './reportSearchResultLoadFailed';
import type { RunSearchResultOpen } from './useSearchResultOpenFeedback';

export type UseOpenUserSearchResultParams = {
  /** The user the search result stands for. */
  user: UserResponse;
  /** Names the component in the notifications the open adds (`origin.emitter`). */
  emitter?: string;
  /**
   * Runs the open with the search panel's opening feedback, the function
   * `useSearchResultOpenFeedback()` returns: "Opening…" while the watch takes longer than 500 ms,
   * and "Couldn't open" with "Try again" (which repeats the whole open) when it fails, in place of
   * "Failed to load the channel". Passed in, so an app using only today's rows doesn't ship it.
   */
  runOpen?: RunSearchResultOpen;
};

/**
 * Opens a user search result: the direct-messaging channel with the user, of the search's
 * `directMessagingChannelType`; for the current user's own result, the channel with only them.
 * Watching creates the channel when it does not exist yet; with `runOpen`, its first message does
 * instead. Once the watch resolves, the channel is added to the channel lists. A failed watch adds
 * the "Failed to load the channel" notification, or with `runOpen` the search panel's opening
 * snackbars.
 *
 * @returns The click handler. Pass it the triggering event, so an `openChannel` override can honor
 * ⌘/ctrl-click.
 */
export const useOpenUserSearchResult = ({
  emitter = 'useOpenUserSearchResult',
  runOpen,
  user,
}: UseOpenUserSearchResultParams) => {
  const { channelManager, client } = useChatContext();
  const { openChannel } = useWorkspaceNavigation();
  const { directMessagingChannelType } = useSearchContext();
  const { t } = useTranslationContext();

  return useCallback(
    (event?: WorkspaceNavigationTriggerEvent) => {
      const getDirectChat = () => {
        // Deduplicated, so the current user's own result opens a channel with only them, and a
        // second open finds it by its one member.
        const memberIds = Array.from(new Set([client.userId as string, user.id]));
        return client.channel(directMessagingChannelType, {
          members: memberIds.map((user_id) => ({ user_id })),
        });
      };
      // Listed only once the watch gives a new DM its ID, since lists refuse a channel without
      // one. `watch()` resolves with the stored instance if another took that ID meanwhile.
      const list = (channel: Channel) => channelManager.ingestChannel(channel);
      if (runOpen) {
        // "Try again" repeats the whole open, as the user may have opened another chat since.
        void runOpen(
          async (isLatest) => {
            const channel = getDirectChat();
            const isOwnResult = user.id === client.userId;
            const isNewDirectMessage =
              !isOwnResult &&
              channel.isProvisional &&
              !(await directMessageExists(channel, user.id));
            if (!isLatest()) return;

            if (isNewDirectMessage) prepareNewDirectMessage(channel, user);
            // The event is forwarded so an `openChannel` override can honor ⌘/ctrl-click.
            openChannel(channel, { event });
            if (!isNewDirectMessage) list(await channel.watch());
          },
          event?.currentTarget as Element | undefined,
        );
        return;
      }
      const newChannel = getDirectChat();
      openChannel(newChannel, { event });
      newChannel.watch().then(list, (error) =>
        reportSearchResultLoadFailed({
          channel: newChannel,
          client,
          emitter,
          error,
          t,
        }),
      );
    },
    [
      channelManager,
      client,
      directMessagingChannelType,
      emitter,
      openChannel,
      runOpen,
      t,
      user,
    ],
  );
};
