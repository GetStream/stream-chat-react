import type React from 'react';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { getSearchSourceStatus, getSearchStatus } from 'stream-chat';
import type { SearchController, SearchControllerState, SearchSource } from 'stream-chat';

import { DefaultSearchSectionItems } from './DefaultSearchSectionItems';
import { runFirstPageQueryAgain } from './runSearchSourceQuery';
import { getSearchSectionTitle } from './sectionLabels';
import { SearchSection as DefaultSearchSection } from './SearchSection';
import { SearchStatusMessage as DefaultSearchStatusMessage } from './SearchStatusMessage';
import {
  focusFirstAvailable,
  focusSearchField,
  getSectionElement,
  getSectionOptions,
  isFocusInOrLost,
} from './searchFocus';
import { getMaxQueryLength } from '../SearchBar/queryLength';
import { useSearchContext } from '../SearchContext';
import { useSearchStatus } from '../hooks/useSearchStatus';
import { useSearchSectionsKeyboardNavigation } from '../hooks/useSearchSectionsKeyboardNavigation';
import { useAnnounceSearchSectionCounts } from '../hooks/useAnnounceSearchSectionCounts';
import type { SearchResultItemComponents } from '../SearchResults/SearchResultItem';
import { useFirstPageLoadRetry } from '../../ListStates/hooks';
import {
  useComponentContext,
  useComponentContextIcons,
  usePanelNavigationEntry,
  useTranslationContext,
} from '../../../context';
import { useStateStore } from '../../../store';

export type SearchSectionsProps = {
  /**
   * Rows by search source `type`, merged over the built-in rows (`DefaultSearchSectionItems`), so
   * adding one keeps the others. A source with no row draws no section.
   */
  sectionItemComponents?: SearchResultItemComponents;
};

const searchControllerStateSelector = ({
  isActive,
  searchQuery,
  sources,
}: SearchControllerState) => ({ isActive, searchQuery, sources });

const warned = new WeakSet<object>();
const warnOnce = (key: object, message: string) => {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(message);
};

const warnedMissingRows = new Set<string>();

/**
 * The whole search as one retried paginator: loading while any active source loads, failed with
 * the whole search's error.
 */
const createWholeSearchPaginator = (searchController: SearchController) => ({
  get isLoading() {
    return searchController.activeSources.some((source) => source.isLoading);
  },
  get lastQueryError() {
    const status = getSearchStatus(searchController);
    return status.status === 'failed' ? status.error : undefined;
  },
});

/**
 * The search results as sections, one per active source, in the controller's order: each shows
 * its title, its first rows and "See all", and opens in "See all" to show every row. The whole
 * search shows the "Start typing to search" hint, no results, or a failed search with "Try again".
 *
 * While search is active, it adds "Search" to the panel's views (`usePanelNavigationEntry`), so
 * `ChannelNavigation`'s header shows it in place of "Chats".
 *
 * Set it as the `SearchResults` slot, and give `<Chat/>` a controller whose
 * sources search at once (`keepSingleActiveSource: false`), such as `UnifiedSearch`'s sections.
 */
export const SearchSections = ({ sectionItemComponents }: SearchSectionsProps) => {
  const { t } = useTranslationContext();
  const { IconExclamationTriangleFill } = useComponentContextIcons();
  const {
    SearchSection = DefaultSearchSection,
    SearchStatusMessage = DefaultSearchStatusMessage,
  } = useComponentContext();
  const { containerRef, expandedSource, searchController } = useSearchContext();
  const { isActive, searchQuery, sources } = useStateStore(
    searchController.state,
    searchControllerStateSelector,
  );
  const searchStatus = useSearchStatus(searchController);
  const searchTitle = t('search.header.title.text', 'Search');
  const panelEntry = useMemo(
    () => (isActive ? { title: searchTitle } : undefined),
    [isActive, searchTitle],
  );
  usePanelNavigationEntry(panelEntry);
  const activeSources = sources.filter((source) => source.isActive);

  const itemComponents = useMemo(
    () => ({ ...DefaultSearchSectionItems, ...sectionItemComponents }),
    [sectionItemComponents],
  );

  useEffect(() => {
    if (sources.length > 1 && searchController.config.keepSingleActiveSource) {
      warnOnce(
        searchController,
        'SearchSections: the search controller keeps one source active ' +
          '(`keepSingleActiveSource: true`), so only its first section searches. Pass ' +
          '`config: { keepSingleActiveSource: false }` to the SearchController.',
      );
    }
  }, [searchController, sources]);

  useEffect(() => {
    sources.forEach(({ type }) => {
      if (itemComponents[type] || warnedMissingRows.has(type)) return;
      warnedMissingRows.add(type);
      console.warn(
        `SearchSections: no row for the search source "${type}", so it draws no section. ` +
          'Add one to `sectionItemComponents`.',
      );
    });
  }, [itemComponents, sources]);

  // The whole search's retry runs the query again on each failed source in one loop, so
  // `UnifiedSearch` sends one request. While it runs, the failure stays shown with its button.
  const wholeSearchPaginator = useMemo(
    () => createWholeSearchPaginator(searchController),
    [searchController],
  );
  const reloadWholeSearch = useCallback(
    () =>
      Promise.all(
        searchController.activeSources
          .filter(
            (source) =>
              getSearchSourceStatus(searchController, source).status === 'failed',
          )
          .map((source) => runFirstPageQueryAgain(source)),
      ),
    [searchController],
  );
  const failedSearch = searchStatus.status === 'failed' ? searchStatus : undefined;
  const {
    error: wholeSearchError,
    isRetrying: isRetryingWholeSearch,
    retry: retryWholeSearch,
  } = useFirstPageLoadRetry({
    failedMessage: t('search.sections.searchFailed.title', "Couldn't load results"),
    firstPageLoadError: failedSearch?.error,
    paginator: wholeSearchPaginator,
    reload: reloadWholeSearch,
  });
  const wholeSearchRetryableRef = useRef(false);
  if (failedSearch) wholeSearchRetryableRef.current = failedSearch.retryable;

  const resultsRef = useRef<HTMLDivElement | null>(null);
  const { onKeyDown } = useSearchSectionsKeyboardNavigation(resultsRef);

  // After the whole search's "Try again" succeeds, focus moves to the first section's first row.
  const focusAfterWholeRetryRef = useRef(false);
  const retryWholeSearchWithFocus = useCallback(() => {
    // Safari doesn't focus a clicked button, so focus on the page body counts as in the results.
    focusAfterWholeRetryRef.current = isFocusInOrLost(resultsRef.current);
    retryWholeSearch();
  }, [retryWholeSearch]);
  // A new text is another search: the retry's focus move no longer applies.
  useEffect(() => {
    focusAfterWholeRetryRef.current = false;
  }, [searchQuery]);
  useEffect(() => {
    if (!focusAfterWholeRetryRef.current || isRetryingWholeSearch) return;
    // A retry that failed again keeps focus on "Try again", and a later search doesn't move it.
    if (wholeSearchError) {
      focusAfterWholeRetryRef.current = false;
      return;
    }
    if (searchStatus.status === 'loading') return;
    focusAfterWholeRetryRef.current = false;
    // The user moved on while the retry ran: focus stays where they went.
    if (!isFocusInOrLost(resultsRef.current)) return;
    const firstOption = getSectionOptions(resultsRef.current)[0];
    if (firstOption) firstOption.focus();
    else focusSearchField(containerRef.current);
  }, [containerRef, isRetryingWholeSearch, searchStatus.status, wholeSearchError]);

  // Opening search from an app control moves focus to the field, unless focus is in the search.
  useEffect(() => {
    if (!isActive) return;
    if (containerRef.current?.contains(document.activeElement)) return;
    focusSearchField(containerRef.current);
  }, [containerRef, isActive]);

  // "See all" moves focus to its back button, which takes focus itself when it appears (the
  // expanded section handles a header that shows none). "Back" moves it to that section's "See all".
  const previousExpandedSourceRef = useRef<SearchSource | undefined>(expandedSource);
  useEffect(() => {
    const previous = previousExpandedSourceRef.current;
    previousExpandedSourceRef.current = expandedSource;
    if (previous === expandedSource) return;
    if (expandedSource || !previous || !isActive) return;
    const section = getSectionElement(resultsRef.current, previous.type);
    focusFirstAvailable({
      container: containerRef.current,
      section,
      targets: [
        section?.querySelector<HTMLElement>('.str-chat__search-section__see-all'),
      ],
    });
  }, [containerRef, expandedSource, isActive]);

  // In "See all", the section's count is announced when it opens and when its first page changes,
  // not when a next page loads: the first count announced for the open section and text is kept.
  const expandedAnnouncementRef = useRef<
    | {
        sections: ReturnType<typeof getSectionCounts>;
        searchQuery: string;
        source: SearchSource;
      }
    | undefined
  >(undefined);
  const getSectionCounts = useCallback(
    (shownSources: SearchSource[]) =>
      shownSources.flatMap((source) => {
        const section = getSectionElement(resultsRef.current, source.type);
        const count = getSectionOptions(section).length;
        if (!section || !count) return [];
        const { hasNext, items } = source.state.getLatestValue();
        return [
          {
            count,
            more: !!hasNext || (items?.length ?? 0) > count,
            title: getSearchSectionTitle(t, source.type),
          },
        ];
      }),
    [t],
  );
  // Announces the shown sections' counts once the search settles.
  const getSections = useCallback(() => {
    if (!expandedSource) {
      expandedAnnouncementRef.current = undefined;
      return getSectionCounts(activeSources);
    }
    const announced = expandedAnnouncementRef.current;
    if (announced?.source === expandedSource && announced.searchQuery === searchQuery) {
      return announced.sections;
    }
    const sections = getSectionCounts([expandedSource]);
    expandedAnnouncementRef.current = sections.length
      ? { searchQuery: searchQuery ?? '', sections, source: expandedSource }
      : undefined;
    return sections;
  }, [activeSources, expandedSource, getSectionCounts, searchQuery]);
  // Settled once the whole search shows sections or no results, and no shown section is loading.
  // A whole failure has its own message.
  const isSettled = useCallback(() => {
    const { status } = getSearchStatus(searchController);
    if (status !== 'sections' && status !== 'no_results') return false;
    const shownSources = expandedSource
      ? [expandedSource]
      : searchController.activeSources;
    return shownSources.every(
      (source) => getSearchSourceStatus(searchController, source).status !== 'loading',
    );
  }, [expandedSource, searchController]);
  // A shown section that failed has its own message, so no results aren't announced beside it.
  const showsFailedSection = useCallback(() => {
    const shownSources = expandedSource
      ? [expandedSource]
      : searchController.activeSources;
    return shownSources.some(
      (source) => getSearchSourceStatus(searchController, source).status === 'failed',
    );
  }, [expandedSource, searchController]);
  useAnnounceSearchSectionCounts(resultsRef, isActive && !!searchQuery, {
    getSections,
    isSettled,
    showsFailedSection,
  });

  // A section's retry that finds nothing can end the whole search with no results: the sections
  // unmount before the section could move focus, which then falls to the page body. When the search
  // turns to no results with focus on the body, it goes to the field, as for a section that hides
  // after its retry.
  const previousSearchStatusRef = useRef(searchStatus.status);
  useEffect(() => {
    const previous = previousSearchStatusRef.current;
    previousSearchStatusRef.current = searchStatus.status;
    if (previous === 'no_results' || searchStatus.status !== 'no_results') return;
    const active = document.activeElement;
    if (!active || active === document.body) focusSearchField(containerRef.current);
  }, [containerRef, searchStatus.status]);

  const maxQueryLength = getMaxQueryLength(sources);
  const queryTooLong =
    typeof maxQueryLength === 'number' &&
    Array.from(searchQuery ?? '').length >= maxQueryLength;

  let content: React.ReactNode;
  if (wholeSearchError) {
    content = (
      <SearchStatusMessage
        isRetrying={isRetryingWholeSearch}
        retry={retryWholeSearchWithFocus}
        retryable={wholeSearchRetryableRef.current}
        searchQuery={searchQuery}
        status='failed'
      />
    );
  } else if (searchStatus.status === 'idle') {
    content = <SearchStatusMessage searchQuery={searchQuery} status='idle' />;
  } else if (searchStatus.status === 'no_results') {
    content = <SearchStatusMessage searchQuery={searchQuery} status='no_results' />;
  } else {
    content = activeSources.map((source) => {
      const itemComponent = itemComponents[source.type];
      if (!itemComponent) return null;
      return (
        <SearchSection itemComponent={itemComponent} key={source.type} source={source} />
      );
    });
  }

  return (
    <>
      {/* Rendered while search is closed too, so a text that reaches the limit is read. */}
      <div className='str-chat__search-sections__query-limit' role='status'>
        {isActive && queryTooLong && (
          <div className='str-chat__search-notice str-chat__search-notice--warning'>
            <IconExclamationTriangleFill className='str-chat__search-notice__icon' />
            <div className='str-chat__search-notice__title'>
              {t(
                'search.sections.queryTooLong.text',
                'Searches can be up to {{ maxQueryLength }} characters',
                { maxQueryLength },
              )}
            </div>
          </div>
        )}
      </div>
      {isActive && (
        <div
          aria-label={t('search.results.searchResults.ariaLabel', 'Search results')}
          className='str-chat__search-sections'
          data-testid='search-sections'
          onKeyDown={onKeyDown}
          ref={resultsRef}
          role='region'
        >
          {content}
        </div>
      )}
    </>
  );
};
