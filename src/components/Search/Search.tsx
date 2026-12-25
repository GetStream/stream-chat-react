import clsx from 'clsx';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SearchControllerState, SearchSource } from 'stream-chat';

import { SearchBar as DefaultSearchBar } from './SearchBar/SearchBar';
import { SearchResults as DefaultSearchResults } from './SearchResults/SearchResults';
import { SearchContextProvider } from './SearchContext';
import { NotificationList as DefaultNotificationList } from '../Notifications/NotificationList';
import { getNotificationTargetTag } from '../Notifications/notificationTarget';
import { useStableId } from '../UtilityComponents/useStableId';
import { useChatContext, useComponentContext } from '../../context';
import { useStateStore } from '../../store';

const searchControllerStateSelector = (nextValue: SearchControllerState) => ({
  isActive: nextValue.isActive,
  searchQuery: nextValue.searchQuery,
});

const SEARCH_NOTIFICATION_TAG = getNotificationTargetTag('search');

export type SearchProps = {
  /** Type of the channel created when a user result is selected. Defaults to `messaging`. */
  directMessagingChannelType?: string;
  /** Disables the search input. */
  disabled?: boolean;
  /** Exits search (clearing query and results) when focus leaves the widget. Defaults to false. */
  exitSearchOnInputBlur?: boolean;
  /**
   * Props spread onto the search `<input>`, e.g. to opt out of password managers or to add `name`.
   * The component's own props, such as `aria-label`, `disabled`, `onBlur`, `onChange`, `type` and
   * `value`, take precedence; `className` is merged.
   */
  inputProps?: React.ComponentPropsWithoutRef<'input'>;
  /** Placeholder of the search input. Defaults to the translated "Search". */
  placeholder?: string;
};

/**
 * The search: the `SearchBar` and `SearchResults` slots, and, while search is active, the
 * `NotificationList` of the `'search'` panel. It holds the section open in "See all" for the
 * sections view, which `SearchContext` passes to the sections.
 */
export const Search = ({
  directMessagingChannelType = 'messaging',
  disabled,
  exitSearchOnInputBlur = false,
  inputProps,
  placeholder,
}: SearchProps) => {
  const {
    NotificationList = DefaultNotificationList,
    SearchBar = DefaultSearchBar,
    SearchResults = DefaultSearchResults,
  } = useComponentContext();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const filterButtonsContainerRef = useRef<HTMLDivElement | null>(null);
  const hintId = useStableId();

  const { client, searchController } = useChatContext();

  const { isActive, searchQuery } = useStateStore(
    searchController.state,
    searchControllerStateSelector,
  );

  const [expandedSource, setExpandedSource] = useState<SearchSource>();
  const expandSource = useCallback(
    (source: SearchSource) => setExpandedSource(source),
    [],
  );
  const collapseSource = useCallback(() => setExpandedSource(undefined), []);
  // "See all" closes when search exits or the field is emptied. Typing keeps it open.
  const shownExpandedSource = isActive && searchQuery ? expandedSource : undefined;
  useEffect(() => {
    if (!isActive || !searchQuery) setExpandedSource(undefined);
  }, [isActive, searchQuery]);

  // The search snackbars refer to results no longer shown once search exits, and would show again
  // when it opens.
  useEffect(() => {
    if (isActive) return;
    client.notifications.notifications
      .filter(({ tags }) => tags?.includes(SEARCH_NOTIFICATION_TAG))
      .forEach(({ id }) => client.notifications.remove(id));
  }, [client, isActive]);

  return (
    <SearchContextProvider
      value={{
        collapseSource,
        containerRef,
        directMessagingChannelType,
        disabled,
        exitSearchOnInputBlur,
        expandedSource: shownExpandedSource,
        expandSource,
        filterButtonsContainerRef,
        hintId,
        inputProps,
        placeholder,
        searchController,
      }}
    >
      <div
        className={clsx('str-chat__search', {
          'str-chat__search--active': isActive,
        })}
        data-testid='search'
        ref={containerRef}
      >
        <SearchBar />
        <SearchResults />
        {isActive && NotificationList && <NotificationList panel='search' />}
      </div>
    </SearchContextProvider>
  );
};
