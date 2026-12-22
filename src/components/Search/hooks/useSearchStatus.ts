import { useEffect, useReducer } from 'react';
import { getSearchSourceStatus, getSearchStatus } from 'stream-chat';
import type {
  SearchController,
  SearchControllerState,
  SearchSource,
  SearchSourceStatus,
  SearchStatus,
} from 'stream-chat';

import { useStateStore } from '../../../store';

const searchControllerStateSelector = ({
  isActive,
  searchQuery,
  sources,
}: SearchControllerState) => ({ isActive, searchQuery, sources });

/**
 * Re-renders whenever one of the sources' states changes. The status helpers read several fields
 * of each source at once, so the component re-renders on any change and computes the status again.
 */
const useRerenderOnSourceChange = (sources: SearchSource[]) => {
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    // `subscribe` calls the handler at once, with no previous value: that call changes nothing.
    const unsubscribes = sources.map((source) =>
      source.state.subscribe((_next, previous) => {
        if (previous !== undefined) rerender();
      }),
    );
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  }, [sources]);
};

/**
 * What the whole search shows, from `getSearchStatus`: kept current as the controller and its
 * sources change.
 */
export const useSearchStatus = (searchController: SearchController): SearchStatus => {
  const { sources } = useStateStore(
    searchController.state,
    searchControllerStateSelector,
  );
  useRerenderOnSourceChange(sources);
  return getSearchStatus(searchController);
};

/**
 * What one search source shows, from `getSearchSourceStatus`: kept current as the controller's
 * text and the source change.
 */
export const useSearchSourceStatus = (
  searchController: SearchController,
  source: SearchSource,
): SearchSourceStatus => {
  useStateStore(searchController.state, searchControllerStateSelector);
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  useEffect(
    () =>
      source.state.subscribe((_next, previous) => {
        if (previous !== undefined) rerender();
      }),
    [source],
  );
  return getSearchSourceStatus(searchController, source);
};
