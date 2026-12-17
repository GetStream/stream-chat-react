import React from 'react';
import type { ComponentType } from 'react';
import type { SearchSourceState, SearchSourceType } from 'stream-chat';

import { DefaultSearchResultItems } from './SearchResultItem';
import { SearchSourceResultListFooter as DefaultSearchSourceResultListFooter } from './SearchSourceResultListFooter';
import { useSearchSourceLabel } from '../hooks';
import { useSearchSourceResultsContext } from '../SearchSourceResultsContext';
import { InfiniteScrollPaginator } from '../../../components/InfiniteScrollPaginator/InfiniteScrollPaginator';
import { useComponentContext, useTranslationContext } from '../../../context';
import { useStateStore } from '../../../store';
import type { SearchResultItemComponents } from './SearchResultItem';

const LISTBOX_CONTENT_PROPS = { role: 'presentation' };

const searchSourceStateSelector = (nextValue: SearchSourceState) => ({
  isLoading: nextValue.isLoading,
  items: nextValue.items,
});

export type SearchSourceResultListProps = {
  /**
   * The minimum interval, in milliseconds, between two checks of the scroll position for loading
   * the next page (`InfiniteScrollPaginator`'s `loadNextDebounceMs`).
   */
  loadMoreDebounceMs?: number;
  loadMoreThresholdPx?: number;
  /**
   * The result item component for each search source type. Defaults to `DefaultSearchResultItems`.
   * Each result renders inside a `role="listbox"`, so a custom item needs a `role="option"`
   * element, as the default items' buttons have; ArrowUp, ArrowDown, Home and End only reach
   * `[role="option"]`.
   */
  SearchResultItems?: SearchResultItemComponents;
};

/**
 * Lists the results of one search source (from `SearchSourceResultsContext`; one list per active
 * source) in a `role="listbox"` named after the source, and loads the next page on scroll.
 */
export const SearchSourceResultList = ({
  loadMoreDebounceMs = 100,
  loadMoreThresholdPx = 80,
  SearchResultItems = DefaultSearchResultItems,
}: SearchSourceResultListProps) => {
  const { t } = useTranslationContext();
  const { SearchSourceResultListFooter = DefaultSearchSourceResultListFooter } =
    useComponentContext();

  const { searchSource } = useSearchSourceResultsContext();
  const { isLoading, items } = useStateStore(
    searchSource.state,
    searchSourceStateSelector,
  );
  const sourceLabel = useSearchSourceLabel(searchSource.type);

  const SearchResultItem = SearchResultItems[
    searchSource.type as SearchSourceType
  ] as ComponentType<{ item: unknown }>;

  if (!SearchResultItem) return null;

  return (
    <div
      className='str-chat__search-source-result-list'
      data-testid='search-source-result-list'
    >
      <InfiniteScrollPaginator
        aria-busy={isLoading || undefined}
        aria-label={t(
          'search.sourceResultList.ariaLabel',
          'Search results: {{ source }}',
          {
            source: sourceLabel,
          },
        )}
        contentProps={LISTBOX_CONTENT_PROPS}
        loadNextDebounceMs={loadMoreDebounceMs}
        loadNextOnScrollToBottom={searchSource.search}
        role='listbox'
        threshold={loadMoreThresholdPx}
      >
        {items?.map((item, i) => (
          <SearchResultItem
            item={item}
            key={`source-search-result-${searchSource.type}-${i}`}
          />
        ))}
        {/* An app turns the footer off with a `null` `SearchSourceResultListFooter`. */}
        {SearchSourceResultListFooter && <SearchSourceResultListFooter />}
      </InfiniteScrollPaginator>
    </div>
  );
};
