import { act, renderHook, waitFor } from '@testing-library/react';

import { useCursorPaginator } from '../hooks/useCursorPaginator';
import type { PaginationFn } from '../hooks/useCursorPaginator';

type Item = { id: string };

const firstPage = { items: [{ id: 'first-1' }, { id: 'first-2' }], next: 'cursor-2' };
const secondPage = { items: [{ id: 'second-1' }], next: undefined };
const otherQueryPage = { items: [{ id: 'other-1' }], next: undefined };

const createPaginationFn = (...pages: Awaited<ReturnType<PaginationFn<Item>>>[]) => {
  const paginationFn = vi.fn<PaginationFn<Item>>();
  pages.forEach((page) => paginationFn.mockResolvedValueOnce(page));
  return paginationFn;
};

const createPendingPage = () => {
  let resolvePage: (page: Awaited<ReturnType<PaginationFn<Item>>>) => void = () => {};
  const page = new Promise<Awaited<ReturnType<PaginationFn<Item>>>>((resolve) => {
    resolvePage = resolve;
  });
  return { page, resolvePage };
};

const renderCursorPaginator = (paginationFn: PaginationFn<Item>) =>
  renderHook(
    ({ paginationFn }: { paginationFn: PaginationFn<Item> }) =>
      useCursorPaginator(paginationFn, true),
    { initialProps: { paginationFn } },
  );

describe('useCursorPaginator', () => {
  it('loads the first page without a cursor when loadFirstPage is set', async () => {
    const paginationFn = createPaginationFn(firstPage);

    const { result } = renderCursorPaginator(paginationFn);

    await waitFor(() =>
      expect(result.current.cursorPaginatorState.getLatestValue().items).toEqual(
        firstPage.items,
      ),
    );
    expect(paginationFn).toHaveBeenCalledTimes(1);
    expect(paginationFn).toHaveBeenCalledWith(undefined);
  });

  it('does not load a page until loadMore is called when loadFirstPage is not set', () => {
    const paginationFn = createPaginationFn(firstPage);

    renderHook(() => useCursorPaginator(paginationFn));

    expect(paginationFn).not.toHaveBeenCalled();
  });

  it('passes the cursor of the loaded page to the next loadMore and appends its items', async () => {
    const paginationFn = createPaginationFn(firstPage, secondPage);
    const { result } = renderCursorPaginator(paginationFn);
    await waitFor(() => expect(paginationFn).toHaveBeenCalledTimes(1));

    await act(() => result.current.loadMore());

    expect(paginationFn).toHaveBeenLastCalledWith(firstPage.next);
    expect(result.current.cursorPaginatorState.getLatestValue()).toMatchObject({
      hasNextPage: false,
      items: [...firstPage.items, ...secondPage.items],
      next: null,
    });
  });

  it('starts a new empty list for a new paginationFn and loads its first page without a cursor', async () => {
    const paginationFn = createPaginationFn(firstPage);
    const otherPaginationFn = createPaginationFn(otherQueryPage);
    const { rerender, result } = renderCursorPaginator(paginationFn);
    await waitFor(() =>
      expect(result.current.cursorPaginatorState.getLatestValue().items).toEqual(
        firstPage.items,
      ),
    );
    const firstStore = result.current.cursorPaginatorState;

    rerender({ paginationFn: otherPaginationFn });

    expect(result.current.cursorPaginatorState).not.toBe(firstStore);
    await waitFor(() =>
      expect(result.current.cursorPaginatorState.getLatestValue().items).toEqual(
        otherQueryPage.items,
      ),
    );
    expect(otherPaginationFn).toHaveBeenCalledTimes(1);
    expect(otherPaginationFn).toHaveBeenCalledWith(undefined);
  });

  it('keeps a page still loading for the previous paginationFn out of the new list', async () => {
    const pendingFirstPage = createPendingPage();
    const paginationFn = vi.fn<PaginationFn<Item>>(() => pendingFirstPage.page);
    const otherPaginationFn = createPaginationFn(otherQueryPage);
    const { rerender, result } = renderCursorPaginator(paginationFn);
    await waitFor(() => expect(paginationFn).toHaveBeenCalledTimes(1));

    rerender({ paginationFn: otherPaginationFn });
    await waitFor(() => expect(otherPaginationFn).toHaveBeenCalledTimes(1));
    await act(async () => {
      pendingFirstPage.resolvePage(firstPage);
      await pendingFirstPage.page;
    });

    expect(result.current.cursorPaginatorState.getLatestValue().items).toEqual(
      otherQueryPage.items,
    );
  });

  it('keeps the list and does not reload it when re-rendered with the same paginationFn', async () => {
    const paginationFn = createPaginationFn(firstPage);
    const { rerender, result } = renderCursorPaginator(paginationFn);
    await waitFor(() =>
      expect(result.current.cursorPaginatorState.getLatestValue().items).toEqual(
        firstPage.items,
      ),
    );
    const { cursorPaginatorState, loadMore } = result.current;

    rerender({ paginationFn });

    expect(result.current.cursorPaginatorState).toBe(cursorPaginatorState);
    expect(result.current.loadMore).toBe(loadMore);
    expect(cursorPaginatorState.getLatestValue().items).toEqual(firstPage.items);
    expect(paginationFn).toHaveBeenCalledTimes(1);
  });
});
