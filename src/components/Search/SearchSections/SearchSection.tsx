import clsx from 'clsx';
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import type { ComponentType } from 'react';
import type { SearchControllerState, SearchSource, SearchSourceState } from 'stream-chat';

import { getSearchSectionName, getSearchSectionTitle } from './sectionLabels';
import { loadNextPageNow, runFirstPageQueryAgain } from './runSearchSourceQuery';
import { SearchRetryButton } from './SearchRetryButton';
import { SearchSectionSkeleton } from './SearchSectionSkeleton';
import { SearchStatusMessage as DefaultSearchStatusMessage } from './SearchStatusMessage';
import {
  focusFirstAvailable,
  focusSearchField,
  getSectionOptions,
  isFocusInOrLost,
} from './searchFocus';
import { useSearchContext } from '../SearchContext';
import { useSearchSourceStatus } from '../hooks/useSearchStatus';
import { useAriaLiveAnnouncer } from '../../Accessibility/useAriaLiveAnnouncer';
import { Button } from '../../Button';
import { PanelBackButton } from '../../PanelNavigation/NavigationBackButton';
import { InfiniteScrollPaginator } from '../../InfiniteScrollPaginator/InfiniteScrollPaginator';
import { useFirstPageLoadRetry } from '../../ListStates/hooks';
import { useNotificationApi } from '../../Notifications/hooks/useNotificationApi';
import { getNotificationTargetPanels } from '../../Notifications/notificationTarget';
import { useStableId } from '../../UtilityComponents/useStableId';
import {
  useChatContext,
  useComponentContext,
  useComponentContextIcons,
  usePanelNavigationEntry,
  useTranslationContext,
} from '../../../context';
import { usePanelNavigationStore } from '../../../context/PanelNavigationContext';
import { useStateStore } from '../../../store';

/** Rows a collapsed section shows; more opens "See all". */
const SEARCH_SECTION_PREVIEW_ROW_COUNT = 3;

/** Skeleton rows an expanded section shows while its first page loads. */
const EXPANDED_SKELETON_ROW_COUNT = 8;

export type SearchSectionProps = {
  /** The row component for the source's items, picked by `SearchSections` by the source's `type`. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  itemComponent: ComponentType<{ item: any }>;
  /** The search source the section shows. */
  source: SearchSource;
};

/** How close to the end of "See all", in pixels, the next page loads. */
const LOAD_NEXT_THRESHOLD = 80;

/** Whether the end of the scrolled list is within `LOAD_NEXT_THRESHOLD`, as when it can't scroll. */
const isNearListEnd = (root: HTMLElement | null) =>
  !!root && root.scrollHeight - root.scrollTop - root.clientHeight < LOAD_NEXT_THRESHOLD;

const sourceStateSelector = ({
  hasNext,
  isLoading,
  isQueryScheduled,
  items,
  lastQueryError,
  lastQueryWarning,
  searchQuery,
}: SearchSourceState) => ({
  hasNext,
  isLoading,
  isQueryScheduled,
  items,
  lastQueryError,
  lastQueryWarning,
  sourceSearchQuery: searchQuery,
});

const searchQuerySelector = ({ searchQuery }: SearchControllerState) => ({ searchQuery });

const isKeyPart = (value: unknown): value is number | string =>
  typeof value === 'string' || typeof value === 'number';

/**
 * A row's key from its `cid` and `id`, whichever it has. Both together: a message carries its
 * channel's `cid`, so two messages of one channel share it, and a channel's `id` repeats across
 * channel types.
 */
const getItemKey = (item: unknown, index: number) => {
  const { cid, id } = (item ?? {}) as { cid?: unknown; id?: unknown };
  const parts = [cid, id].filter(isKeyPart);
  return parts.length ? parts.join('|') : index;
};

/**
 * One section of the search sections view, by its source's status (`getSearchSourceStatus`):
 *
 * - hidden while the source is `idle`, `empty` or `unavailable` (open in "See all", it shows no
 *   results);
 * - its title and skeleton rows while it loads;
 * - its title and a notice with "Try again" when its first page failed;
 * - collapsed, its title, "See all" when it has more rows, and its first 3 rows;
 * - open in "See all", every row, more on scroll, and "Error loading more" as a snackbar when a
 *   next page fails.
 *
 * It stays mounted while hidden, so it can move focus after its own retry.
 */
export const SearchSection = ({
  itemComponent: ItemComponent,
  source,
}: SearchSectionProps) => {
  const { t } = useTranslationContext();
  const { IconExclamationCircleFill } = useComponentContextIcons();
  const {
    ListEndReachedUI,
    ListFirstPageLoadingUI,
    ListLoadingNextPageUI,
    SearchStatusMessage = DefaultSearchStatusMessage,
  } = useComponentContext();
  const { client } = useChatContext();
  const { addNotification, removeNotification } = useNotificationApi();
  const announce = useAriaLiveAnnouncer();
  const { collapseSource, containerRef, expandedSource, expandSource, searchController } =
    useSearchContext();
  const hasPanelNavigation = !!usePanelNavigationStore();
  const sourceStatus = useSearchSourceStatus(searchController, source);
  const {
    hasNext,
    isLoading,
    isQueryScheduled,
    items,
    lastQueryError,
    lastQueryWarning,
    sourceSearchQuery,
  } = useStateStore(source.state, sourceStateSelector);
  const { searchQuery } = useStateStore(searchController.state, searchQuerySelector);

  const expanded = expandedSource === source;
  const title = getSearchSectionTitle(t, source.type);
  const name = getSearchSectionName(t, source.type);
  const titleId = useStableId();
  const noteId = useStableId();
  const sectionRef = useRef<HTMLElement | null>(null);
  // Open in "See all", the section's title and back button show in the panel's header.
  const backLabel = t('search.sections.back.ariaLabel', 'Back to all results');
  const panelEntry = useMemo(
    () =>
      expanded && collapseSource
        ? { backLabel, onBack: collapseSource, title }
        : undefined,
    [backLabel, collapseSource, expanded, title],
  );
  usePanelNavigationEntry(panelEntry);
  // "See all" unmounts its button, and the back button that takes focus mounts a render later, in
  // the panel's header, once the entry is added. A header that shows none (an app's that doesn't
  // forward `StartContent`) leaves focus lost, so on the next frame it goes into the section.
  useEffect(() => {
    if (!expanded) return undefined;
    const frame = requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active && active !== document.body) return;
      focusFirstAvailable({
        container: containerRef.current,
        section: sectionRef.current,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [containerRef, expanded]);

  // A retry keeps showing the failure it retries, so the notice and its focused "Try again" stay.
  const reload = useCallback(() => runFirstPageQueryAgain(source), [source]);
  const failedStatus = sourceStatus.status === 'failed' ? sourceStatus : undefined;
  const {
    error: firstPageError,
    isRetrying,
    retry,
  } = useFirstPageLoadRetry({
    failedMessage: t('search.sections.loadError.text', "Couldn't load {{ section }}", {
      section: name,
    }),
    firstPageLoadError: failedStatus?.error,
    paginator: source,
    reload,
  });
  // Whether the shown failure offers "Try again": kept while its retry runs, as the status is then
  // `loading`.
  const retryableRef = useRef(false);
  if (failedStatus) retryableRef.current = failedStatus.retryable;

  // After this section's own retry, focus moves on: to its first option once it has rows, or to
  // the field once it has none and hides.
  const focusAfterRetryRef = useRef(false);
  const retryWithFocus = useCallback(() => {
    // Safari doesn't focus a clicked button, so focus on the page body counts as in the section.
    focusAfterRetryRef.current = isFocusInOrLost(sectionRef.current);
    retry();
  }, [retry]);
  // A new text is another search: the retry's focus move no longer applies.
  useEffect(() => {
    focusAfterRetryRef.current = false;
  }, [searchQuery]);
  useEffect(() => {
    if (!focusAfterRetryRef.current || isRetrying) return;
    // A retry that failed again keeps focus on its "Try again", and a later search doesn't move it.
    if (firstPageError) {
      focusAfterRetryRef.current = false;
      return;
    }
    if (sourceStatus.status === 'loading') return;
    focusAfterRetryRef.current = false;
    // The user moved on while the retry ran: focus stays where they went.
    if (!isFocusInOrLost(sectionRef.current)) return;
    if (sourceStatus.status === 'results') {
      focusFirstAvailable({
        container: containerRef.current,
        section: sectionRef.current,
      });
    } else if (sourceStatus.status !== 'failed') {
      // The section hides; the other sections' counts are unchanged, so only this one is said.
      announce(
        t('search.sections.noSectionResults.ariaLabel', '{{ section }}: no results', {
          section: title,
        }),
      );
      focusSearchField(containerRef.current);
    }
  }, [announce, containerRef, firstPageError, isRetrying, sourceStatus.status, t, title]);

  // "Error loading more": one snackbar per failed next page in "See all". While it shows, the end
  // of the list loads nothing, so a list too short to scroll doesn't retry in a loop.
  const loadMoreNotificationIdRef = useRef<string | undefined>(undefined);
  const reportedErrorRef = useRef<{ error: Error; searchQuery: string } | undefined>(
    undefined,
  );
  const isLoadMoreSnackbarShown = useCallback(() => {
    const id = loadMoreNotificationIdRef.current;
    return !!id && client.notifications.notifications.some((n) => n.id === id);
  }, [client]);
  const removeLoadMoreSnackbar = useCallback(() => {
    const id = loadMoreNotificationIdRef.current;
    loadMoreNotificationIdRef.current = undefined;
    if (id) removeNotification(id);
  }, [removeNotification]);

  const hasItems = !!items?.length;
  // A failure of the text in the field: while a new text waits for its query, the old failure
  // still shows in the source's state, and is not reported again.
  const nextPageFailed =
    hasItems &&
    !isLoading &&
    !isQueryScheduled &&
    sourceSearchQuery === searchQuery &&
    !!lastQueryError;

  useEffect(() => {
    if (!expanded || !nextPageFailed || !lastQueryError) return;
    const reported = reportedErrorRef.current;
    if (reported?.error === lastQueryError) return;
    reportedErrorRef.current = { error: lastQueryError, searchQuery };
    // A load-more asked for before the snackbar was added waits out the source's debounce, and would
    // send the failed page again: the failure removes the skeleton row, and the paginator checks the
    // list's end on that resize. No new text waits (`nextPageFailed`), so only the load-more goes.
    source.cancelScheduledQuery();
    removeLoadMoreSnackbar();
    // With no next page left, there is nothing to try again.
    const retryable =
      !!hasNext &&
      (source.isRetryableError ? source.isRetryableError(lastQueryError) : true);
    const id = addNotification({
      actions: retryable
        ? [
            {
              handler: () => {
                // The snackbar's button unmounts with it: focus moves to the last row first, so
                // the new page follows it.
                const options = getSectionOptions(sectionRef.current);
                options[options.length - 1]?.focus();
                removeLoadMoreSnackbar();
                void loadNextPageNow(source).catch(() => undefined);
              },
              label: t('common.tryAgain.label', 'Try again'),
            },
          ]
        : undefined,
      duration: 0,
      emitter: 'SearchSection',
      error: lastQueryError,
      message: t('search.sections.loadMoreFailed.text', 'Error loading more'),
      severity: 'error',
      targetPanels: ['search'],
    });
    loadMoreNotificationIdRef.current = id;
  }, [
    addNotification,
    expanded,
    hasNext,
    lastQueryError,
    nextPageFailed,
    removeLoadMoreSnackbar,
    searchQuery,
    source,
    t,
  ]);

  // The snackbar goes once its failure no longer applies: a page loaded or the text changed. Closing
  // the section removes it too, but the error stays reported: reopening "See all" without a new
  // request doesn't report it again.
  useEffect(() => {
    const reported = reportedErrorRef.current;
    if (!reported) return;
    const sameFailure =
      lastQueryError === reported.error && searchQuery === reported.searchQuery;
    if (!sameFailure) reportedErrorRef.current = undefined;
    if (!sameFailure || !expanded) removeLoadMoreSnackbar();
  }, [expanded, lastQueryError, removeLoadMoreSnackbar, searchQuery]);

  useEffect(() => () => removeLoadMoreSnackbar(), [removeLoadMoreSnackbar]);

  const loadNextOnScrollToBottom = useCallback(() => {
    if (isLoadMoreSnackbarShown()) return;
    void source.search();
  }, [isLoadMoreSnackbarShown, source]);

  // Closing the snackbar ends the pause, and the list loads at its end as it would on a scroll. The
  // paginator checks the end only on a scroll or a resize, and closing the floating snackbar causes
  // neither, so a list too short to scroll would never load again. It loads at once, not through
  // `search()`, which loads nothing for a while after a failed page. The section's own removals
  // (a page loaded, "Try again", a new text, closing "See all") clear the id first, and don't get
  // here.
  // A newer search snackbar ("Opening…", "Couldn't open") that takes the snackbar's place removes it
  // too. That is no close, and the newer one stays in the store, so nothing loads: a page failing
  // again would push it out with its own "Try again". The list then loads on its next scroll or
  // resize, or with a new text.
  const scrollRootRef = useRef<HTMLDivElement | null>(null);
  useEffect(
    () =>
      client.notifications.store.subscribe(({ notifications }) => {
        const id = loadMoreNotificationIdRef.current;
        if (!id || notifications.some((notification) => notification.id === id)) return;
        loadMoreNotificationIdRef.current = undefined;
        const searchNotificationShown = notifications.some((notification) =>
          getNotificationTargetPanels(notification).includes('search'),
        );
        if (searchNotificationShown) return;
        if (isNearListEnd(scrollRootRef.current))
          void loadNextPageNow(source).catch(() => undefined);
      }),
    [client, source],
  );

  const status = firstPageError ? 'failed' : sourceStatus.status;
  const hidden = status === 'idle' || status === 'empty' || status === 'unavailable';

  // Outside "See all", every section shows; in it, only the open one.
  if (expandedSource && !expanded) return null;

  // Outside a panel (no `PanelNavigationProvider`), no header shows the section's title and back
  // button, so "See all" shows its own back row at its top.
  const expandedHeader =
    expanded && !hasPanelNavigation && collapseSource ? (
      <div className='str-chat__channel-list__header str-chat__search-section__back-row'>
        <PanelBackButton
          aria-label={backLabel}
          className='str-chat__search-section__back-button'
          onBack={collapseSource}
        />
        <h2 className='str-chat__channel-list__header__title str-chat__search-section__back-row-title'>
          {title}
        </h2>
      </div>
    ) : null;

  if (hidden) {
    if (!expanded) return null;
    return (
      <section
        className='str-chat__search-section str-chat__search-section--expanded'
        data-search-section-type={source.type}
        data-testid='search-section'
        ref={sectionRef}
      >
        {expandedHeader}
        <SearchStatusMessage searchQuery={searchQuery} status='no_results' />
      </section>
    );
  }

  const note = lastQueryWarning ? (
    <div className='str-chat__search-section__note' id={noteId}>
      {t(
        'search.sections.partialResults.text',
        'Only your most recent conversations were searched.',
      )}
    </div>
  ) : null;

  const showsSeeAll =
    !expanded &&
    !!expandSource &&
    status === 'results' &&
    (!!hasNext || (items?.length ?? 0) > SEARCH_SECTION_PREVIEW_ROW_COUNT);

  const header = expanded ? null : (
    <div className='str-chat__search-section__header'>
      <h2 className='str-chat__search-section__title' id={titleId} tabIndex={-1}>
        {title}
      </h2>
      {showsSeeAll && (
        <Button
          appearance='ghost'
          aria-label={t('search.sections.seeAll.ariaLabel', 'See all {{ section }}', {
            section: name,
          })}
          className='str-chat__search-section__see-all'
          onClick={() => expandSource?.(source)}
          size='sm'
          variant='primary'
        >
          {t('search.sections.seeAll.label', 'See all')}
        </Button>
      )}
    </div>
  );

  const listboxProps = {
    'aria-describedby': note ? noteId : undefined,
    'aria-label': expanded ? title : undefined,
    'aria-labelledby': expanded ? undefined : titleId,
    className: 'str-chat__search-section__list',
    role: 'listbox',
  } as const;

  let body: React.ReactNode;
  if (status === 'failed') {
    body = (
      <div className='str-chat__search-notice str-chat__search-notice--error'>
        <IconExclamationCircleFill className='str-chat__search-notice__icon' />
        <div className='str-chat__search-notice__content'>
          <div className='str-chat__search-notice__title'>
            {t('search.sections.loadError.text', "Couldn't load {{ section }}", {
              section: name,
            })}
          </div>
          <div className='str-chat__search-notice__text'>
            {t(
              'search.sections.otherResultsAvailable.text',
              'Your other results are still available.',
            )}
          </div>
        </div>
      </div>
    );
  } else if (status === 'loading') {
    body =
      expanded && ListFirstPageLoadingUI ? (
        <ListFirstPageLoadingUI />
      ) : (
        <SearchSectionSkeleton
          compact={source.type === 'users'}
          rows={expanded ? EXPANDED_SKELETON_ROW_COUNT : SEARCH_SECTION_PREVIEW_ROW_COUNT}
        />
      );
  } else if (!expanded) {
    body = (
      <div {...listboxProps}>
        {items?.slice(0, SEARCH_SECTION_PREVIEW_ROW_COUNT).map((item, index) => (
          <ItemComponent item={item} key={getItemKey(item, index)} />
        ))}
      </div>
    );
  } else {
    let footer: React.ReactNode = null;
    if (isLoading) {
      footer = ListLoadingNextPageUI ? (
        <ListLoadingNextPageUI isLoading position='bottom' />
      ) : (
        <SearchSectionSkeleton compact={source.type === 'users'} rows={1} />
      );
    } else if (!lastQueryError && !hasNext) {
      footer = ListEndReachedUI ? (
        <ListEndReachedUI hasEnded reached='bottom' />
      ) : (
        // Hidden from assistive technology: the result count announces the end of the list.
        <div aria-hidden='true' className='str-chat__search-section__end'>
          {t('common.resultsLoaded.label', 'All results loaded')}
        </div>
      );
    }
    body = (
      <InfiniteScrollPaginator
        className='str-chat__search-section__scroll'
        loadNextDebounceMs={100}
        loadNextOnScrollToBottom={loadNextOnScrollToBottom}
        ref={scrollRootRef}
        threshold={LOAD_NEXT_THRESHOLD}
      >
        <div {...listboxProps}>
          {items?.map((item, index) => (
            <ItemComponent item={item} key={getItemKey(item, index)} />
          ))}
        </div>
        {footer}
      </InfiniteScrollPaginator>
    );
  }

  return (
    <section
      className={clsx(
        'str-chat__search-section',
        `str-chat__search-section--${source.type}`,
        {
          'str-chat__search-section--expanded': expanded,
          'str-chat__search-section--failed': status === 'failed',
        },
      )}
      data-search-section-type={source.type}
      data-testid='search-section'
      ref={sectionRef}
    >
      {expandedHeader}
      {header}
      {note}
      {body}
      {status === 'failed' && retryableRef.current && (
        <SearchRetryButton
          aria-label={t(
            'search.sections.tryAgain.ariaLabel',
            'Try again: {{ section }}',
            {
              section: name,
            },
          )}
          className='str-chat__search-section__retry-button'
          isRetrying={isRetrying}
          retry={retryWithFocus}
        />
      )}
    </section>
  );
};
