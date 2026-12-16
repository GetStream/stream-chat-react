import { useCallback, useState } from 'react';
import { useManagePollVotesRealtime } from './useManagePollVotesRealtime';
import type {
  CursorPaginatorState,
  PaginationFn,
} from '../../InfiniteScrollPaginator/hooks/useCursorPaginator';
import { useCursorPaginator } from '../../InfiniteScrollPaginator/hooks/useCursorPaginator';
import { usePollVotesFirstPageLoadRetry } from './usePollVotesFirstPageLoadRetry';
import { usePollContext, useTranslationContext } from '../../../context';

import { useStateStore } from '../../../store';
import { ManagedVoteType } from '../constants';
import type { PollAnswersQueryParams, PollVoteResponseData } from 'stream-chat';

const paginationStateSelector = (
  state: CursorPaginatorState<PollVoteResponseData>,
): [Error | undefined, boolean, boolean] => [
  state.error,
  state.hasNextPage,
  state.loading,
];

type UsePollAnswerPaginationParams = {
  paginationParams?: PollAnswersQueryParams;
};

/**
 * Pages through the comments of the poll in `PollContext`, newest first, and adds, updates and
 * removes comments in realtime (realtime comments ignore `paginationParams.filter`). Every page
 * uses the `paginationParams` the list mounted with; to start over with other params, give the
 * component that calls the hook a new `key`.
 */
export const usePollAnswerPagination = ({
  paginationParams,
}: UsePollAnswerPaginationParams = {}) => {
  const { poll } = usePollContext();
  const { t } = useTranslationContext();

  const [queryParams] = useState(paginationParams);

  const paginationFn = useCallback<PaginationFn<PollVoteResponseData>>(
    async (next) => {
      const { next: newNext, votes } = await poll.queryAnswers({
        filter: queryParams?.filter,
        options: !next ? queryParams?.options : { ...queryParams?.options, next },
        sort: [{ direction: -1, field: 'created_at' }, ...(queryParams?.sort ?? [])],
      });
      return { items: votes, next: newNext };
    },
    [queryParams, poll],
  );

  const { cursorPaginatorState, loadMore } = useCursorPaginator(paginationFn, true);
  const answers = useManagePollVotesRealtime<PollVoteResponseData>(
    ManagedVoteType.Answer,
    cursorPaginatorState,
  );
  const [error, hasNextPage, loading] = useStateStore(
    cursorPaginatorState,
    paginationStateSelector,
  );
  const firstPageLoadRetry = usePollVotesFirstPageLoadRetry({
    cursorPaginatorState,
    loadedMessage: t('poll.answerList.loaded.text', 'Comments loaded'),
    loadMore,
  });

  return {
    answers,
    error,
    firstPageLoadRetry,
    hasNextPage,
    loading,
    loadMore,
  };
};
