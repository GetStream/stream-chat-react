import { useCallback, useState } from 'react';
import { useManagePollVotesRealtime } from './useManagePollVotesRealtime';
import type {
  CursorPaginatorState,
  PaginationFn,
} from '../../InfiniteScrollPaginator/hooks/useCursorPaginator';
import { useCursorPaginator } from '../../InfiniteScrollPaginator/hooks/useCursorPaginator';
import { usePollVotesFirstPageLoadRetry } from './usePollVotesFirstPageLoadRetry';
import { useStateStore } from '../../../store';
import { ManagedVoteType } from '../constants';
import { usePollContext, useTranslationContext } from '../../../context';

import type { PollOptionVotesQueryParams, PollVoteResponseData } from 'stream-chat';

const paginationStateSelector = (
  state: CursorPaginatorState<PollVoteResponseData>,
): [Error | undefined, boolean, boolean] => [
  state.error,
  state.hasNextPage,
  state.loading,
];

type UsePollOptionVotesPaginationParams = {
  paginationParams: PollOptionVotesQueryParams;
};

/**
 * Pages through the votes for one option of the poll in `PollContext`, newest first, kept up to
 * date in realtime (realtime votes follow only `filter.option_id`). Every page uses the
 * `paginationParams` the list mounted with; to start over with other params, give the component
 * that calls the hook a new `key`.
 */
export const usePollOptionVotesPagination = ({
  paginationParams,
}: UsePollOptionVotesPaginationParams) => {
  const { poll } = usePollContext();
  const { t } = useTranslationContext();

  const [queryParams] = useState(paginationParams);

  const paginationFn = useCallback<PaginationFn<PollVoteResponseData>>(
    async (next) => {
      const { next: newNext, votes } = await poll.queryOptionVotes({
        filter: queryParams.filter,
        options: !next ? queryParams.options : { ...queryParams.options, next },
        sort: [{ direction: -1, field: 'created_at' }, ...(queryParams.sort ?? [])],
      });
      return { items: votes, next: newNext };
    },
    [queryParams, poll],
  );

  const { cursorPaginatorState, loadMore } = useCursorPaginator(paginationFn, true);
  const votes = useManagePollVotesRealtime<PollVoteResponseData>(
    ManagedVoteType.Vote,
    cursorPaginatorState,
    queryParams.filter.option_id,
  );
  const [error, hasNextPage, loading] = useStateStore(
    cursorPaginatorState,
    paginationStateSelector,
  );
  const firstPageLoadRetry = usePollVotesFirstPageLoadRetry({
    cursorPaginatorState,
    loadedMessage: t('poll.optionVotes.loaded.text', 'Votes loaded'),
    loadMore,
  });

  return {
    error,
    firstPageLoadRetry,
    hasNextPage,
    loading,
    loadMore,
    votes,
  };
};
