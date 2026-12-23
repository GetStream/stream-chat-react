import { useContext, useRef } from 'react';
import type { SearchControllerState, StreamChat } from 'stream-chat';

import { SearchContext } from '../SearchContext';
import { useNotificationApi } from '../../Notifications/hooks/useNotificationApi';
import { useChatContext, useTranslationContext } from '../../../context';
import { useStableCallback } from '../../../utils/useStableCallback';

/** How long an open may take before "Opening…" shows, so a fast open doesn't flash it. */
export const SEARCH_RESULT_OPENING_DELAY_MS = 500;

/** Tags the "Opening…" and "Couldn't open" snackbars, so a new open can remove them. */
export const SEARCH_RESULT_OPEN_NOTIFICATION_TAG = 'search-result-open';

export type UseSearchResultOpenFeedbackParams = {
  /** Names the component in the notifications (`origin.emitter`). */
  emitter: string;
};

/**
 * Opens a search result, as its click does, and returns the promise of the request the open waits
 * on. "Try again" calls it again. `isLatest()` turns `false` once a newer open from search has
 * started or search has exited: an open that navigates after a request checks it first.
 */
export type SearchResultOpen = (isLatest: () => boolean) => Promise<unknown>;

/**
 * Runs `open`, showing the search panel's "Opening…" snackbar while it takes longer than
 * {@link SEARCH_RESULT_OPENING_DELAY_MS}, and "Couldn't open" with "Try again" when it fails.
 * `trigger` is the element that started the open, usually the clicked row: "Try again" moves focus
 * back to it, or to the search field when it is gone, before its own button unmounts.
 */
export type RunSearchResultOpen = (
  open: SearchResultOpen,
  trigger?: Element | null,
) => Promise<void>;

// The latest open per client, across rows: an earlier open that settles later adds nothing.
const latestOpenByClient = new WeakMap<StreamChat, number>();

const isActiveSelector = ({ isActive }: SearchControllerState) => ({ isActive });

const removeSearchResultOpenNotifications = (client: StreamChat) => {
  client.notifications.notifications
    .filter(({ tags }) => tags?.includes(SEARCH_RESULT_OPEN_NOTIFICATION_TAG))
    .forEach(({ id }) => client.notifications.remove(id));
};

const focusAfterRetry = (
  trigger: Element | null | undefined,
  container: HTMLElement | null | undefined,
) => {
  if (trigger instanceof HTMLElement && trigger.isConnected) {
    trigger.focus();
    return;
  }
  // The default `SearchBar`'s field, else the first field of a custom one.
  (
    container?.querySelector<HTMLInputElement>('.str-chat__search-bar__input') ??
    container?.querySelector<HTMLInputElement>('input')
  )?.focus();
};

/**
 * The opening feedback of the search sections' rows. Both snackbars target the `'search'`
 * notification panel. One open at a time: a new open removes the snackbars of earlier ones, and an
 * earlier open that settles later adds nothing. Once search exits, an open adds nothing and removes
 * its "Opening…". Internal: the rows and the click hooks call it.
 *
 * @returns `runOpen(open, trigger)`, which settles when `open`'s promise does and never rejects.
 */
export const useSearchResultOpenFeedback = ({
  emitter,
}: UseSearchResultOpenFeedbackParams): RunSearchResultOpen => {
  const { client, searchController } = useChatContext();
  const { addNotification, removeNotification } = useNotificationApi();
  const { t } = useTranslationContext();
  // Optional: nothing here needs `Search` but the focus fallback.
  const containerRef = useContext(SearchContext)?.containerRef;
  // Read at use time: the timer, the failure and "Try again" run after later renders, e.g. once a
  // modal dialog opened meanwhile, which `addNotification` then targets too.
  const latest = useRef({
    addNotification,
    client,
    containerRef,
    emitter,
    removeNotification,
    searchController,
    t,
  });
  latest.current = {
    addNotification,
    client,
    containerRef,
    emitter,
    removeNotification,
    searchController,
    t,
  };

  const runOpen: RunSearchResultOpen = useStableCallback(
    async (open: SearchResultOpen, trigger?: Element | null) => {
      const { client, searchController } = latest.current;
      const openId = (latestOpenByClient.get(client) ?? 0) + 1;
      latestOpenByClient.set(client, openId);
      removeSearchResultOpenNotifications(client);

      // Once search exits, this open adds nothing, even after search is entered again: its
      // result is no longer shown. Without a controller in `ChatContext` (only outside `<Chat/>`,
      // which always provides one), search counts as open.
      let searchExited = !(searchController?.state.getLatestValue().isActive ?? true);
      const isLatest = () => latestOpenByClient.get(client) === openId && !searchExited;

      let openingId: string | undefined;
      const removeOpening = () => {
        if (!openingId) return;
        latest.current.removeNotification(openingId);
        openingId = undefined;
      };
      const openingTimeout = setTimeout(() => {
        if (!isLatest()) return;
        const { addNotification, emitter, t } = latest.current;
        openingId = addNotification({
          emitter,
          message: t('search.sections.openingResult.text', 'Opening…'),
          severity: 'loading',
          tags: [SEARCH_RESULT_OPEN_NOTIFICATION_TAG],
          targetPanels: ['search'],
        });
      }, SEARCH_RESULT_OPENING_DELAY_MS);
      // `<Search/>` removes the search snackbars on exit, which can come before the open settles.
      const unsubscribeFromSearch = searchController?.state.subscribeWithSelector(
        isActiveSelector,
        ({ isActive }) => {
          if (isActive) return;
          searchExited = true;
          clearTimeout(openingTimeout);
          removeOpening();
        },
      );
      const settle = () => {
        clearTimeout(openingTimeout);
        unsubscribeFromSearch?.();
        removeOpening();
      };

      try {
        await open(isLatest);
        settle();
      } catch (error) {
        settle();
        if (!isLatest()) return;
        const { addNotification, emitter, t } = latest.current;
        const failedId = addNotification({
          actions: [
            {
              handler: () => {
                // The button unmounts with its snackbar, so focus moves first.
                focusAfterRetry(trigger, latest.current.containerRef?.current);
                latest.current.removeNotification(failedId);
                void runOpen(open, trigger);
              },
              label: t('common.tryAgain.label', 'Try again'),
            },
          ],
          duration: 0,
          emitter,
          error: error instanceof Error ? error : new Error(String(error)),
          message: t('search.sections.openResultFailed.text', "Couldn't open"),
          severity: 'error',
          tags: [SEARCH_RESULT_OPEN_NOTIFICATION_TAG],
          targetPanels: ['search'],
        });
      }
    },
  );

  return runOpen;
};
