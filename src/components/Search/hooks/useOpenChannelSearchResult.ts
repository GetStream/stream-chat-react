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
  /**
   * The channel the search result stands for: a `Channel`, or a function that resolves it when the
   * result is opened (and again on "Try again"), so drawing the result stores no channel. A
   * resolved channel is listed once its watch loads it.
   */
  channel: Channel | (() => Channel);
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
 * the channel lists. A failed watch adds
 * the "Failed to load the channel" notification, or with `runOpen` the search panel's opening
 * snackbars.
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
      // Resolved on each open, so "Try again" takes the instance the app holds by then.
      const resolveChannel = () => (typeof channel === 'function' ? channel() : channel);
      const openResult = (instance: Channel) => {
        // The event is forwarded so an `openChannel` override (via `deriveWorkspaceNavigation`)
        // can honor ⌘/ctrl-click.
        openChannel(instance, { event });
        // Neither channel search nor `Channel` watches, so watch here to receive its events.
        const watched = instance.watch();
        if (instance !== channel) {
          // A new instance has no data until the watch resolves, and the lists match a channel by
          // its data, so it is listed only then.
          return watched.then((loaded) => channelManager.ingestChannel(loaded));
        }
        // The channel manager adds it to the lists that own it (deduped by cid, sorted, filtered)
        // without a re-query.
        channelManager.ingestChannel(instance);
        return watched;
      };
      if (runOpen) {
        // "Try again" repeats the whole open, as the user may have opened another chat since.
        void runOpen(
          () => openResult(resolveChannel()),
          event?.currentTarget as Element | undefined,
        );
        return;
      }
      const instance = resolveChannel();
      openResult(instance).catch((error) =>
        reportSearchResultLoadFailed({ channel: instance, client, emitter, error, t }),
      );
    },
    [channel, channelManager, client, emitter, openChannel, runOpen, t],
  );
};
