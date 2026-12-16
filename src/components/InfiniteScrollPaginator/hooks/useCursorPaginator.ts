import uniqBy from 'lodash.uniqby';
import { useEffect, useMemo } from 'react';
import { StateStore } from '@stream-io/state-store';

export type CursorPaginatorState<T> = {
  hasNextPage: boolean;
  items: T[];
  latestPageItems: T[];
  loading: boolean;
  error?: Error;
  next?: string | null;
};

export type CursorPaginatorStateStore<T> = StateStore<CursorPaginatorState<T>>;

export type PaginationFn<T> = (next?: string) => Promise<{ items: T[]; next?: string }>;

const createCursorPaginator = <T>(paginationFn: PaginationFn<T>) => {
  const cursorPaginatorState = new StateStore<CursorPaginatorState<T>>({
    hasNextPage: true,
    items: [],
    latestPageItems: [],
    loading: false,
  });

  const loadMore = async () => {
    const { loading, next: currentNext } = cursorPaginatorState.getLatestValue();
    if (currentNext === null || loading) return;

    cursorPaginatorState.partialNext({ loading: true });

    try {
      const { items, next } = await paginationFn(currentNext);
      // A page that loads clears the error of a failed query before it.
      cursorPaginatorState.next((prev) => ({
        ...prev,
        error: undefined,
        hasNextPage: !!next,
        items: uniqBy(prev.items.concat(items), 'id'),
        latestPageItems: items,
        next: next || null,
      }));
    } catch (error) {
      cursorPaginatorState.partialNext({ error: error as Error });
    }
    cursorPaginatorState.partialNext({ loading: false });
  };

  return { cursorPaginatorState, loadMore };
};

/**
 * Pages through a cursor-paginated query. Each `paginationFn` gets a list of its own: a new one
 * starts an empty list and, with `loadFirstPage` set, loads its first page. Memoize
 * `paginationFn`, so the list lasts as long as its query.
 */
export const useCursorPaginator = <T>(
  paginationFn: PaginationFn<T>,
  loadFirstPage?: boolean,
) => {
  const { cursorPaginatorState, loadMore } = useMemo(
    () => createCursorPaginator(paginationFn),
    [paginationFn],
  );

  useEffect(() => {
    const { items } = cursorPaginatorState.getLatestValue();
    if (!loadFirstPage || items.length) return;
    loadMore();
  }, [cursorPaginatorState, loadFirstPage, loadMore]);

  return {
    cursorPaginatorState,
    loadMore,
  };
};
