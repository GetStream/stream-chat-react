import { useCallback } from 'react';
import type { Channel } from 'stream-chat';

import {
  useChatContext,
  useTranslationContext,
  useWorkspaceNavigation,
} from '../../../context';
import type { WorkspaceNavigationTriggerEvent } from '../../../context';
import { reportSearchResultLoadFailed } from './reportSearchResultLoadFailed';
import type { RunSearchResultOpen } from './useSearchResultOpenFeedback';

export type UseOpenChannelSearchResultParams = {
  /** The channel the search result stands for. */
  channel: Channel;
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
 * Opens a channel search result: shows the channel in the workspace, watches it, and adds it to
 * the channel lists. A failed watch adds the "Failed to load the channel" notification, or with
 * `runOpen` the search panel's opening snackbars.
 *
 * @returns The click handler. Pass it the triggering event, so an `openChannel` override can honor
 * ⌘/ctrl-click.
 */
export const useOpenChannelSearchResult = ({
  channel,
  emitter = 'useOpenChannelSearchResult',
  runOpen,
}: UseOpenChannelSearchResultParams) => {
  const { openChannel } = useWorkspaceNavigation();
  const { channelManager, client } = useChatContext();
  const { t } = useTranslationContext();

  return useCallback(
    (event?: WorkspaceNavigationTriggerEvent) => {
      const openResult = () => {
        // The event is forwarded so an `openChannel` override (via `deriveWorkspaceNavigation`)
        // can honor ⌘/ctrl-click.
        openChannel(channel, { event });
        // Neither channel search nor `Channel` watches, so watch here to receive its events.
        const watched = channel.watch();
        // The channel manager adds it to the lists that own it (deduped by cid, sorted, filtered)
        // without a re-query.
        channelManager.ingestChannel(channel);
        return watched;
      };
      if (runOpen) {
        // "Try again" repeats the whole open, as the user may have opened another chat since.
        void runOpen(openResult, event?.currentTarget as Element | undefined);
        return;
      }
      openResult().catch((error) =>
        reportSearchResultLoadFailed({ channel, client, emitter, error, t }),
      );
    },
    [channel, channelManager, client, emitter, openChannel, runOpen, t],
  );
};
