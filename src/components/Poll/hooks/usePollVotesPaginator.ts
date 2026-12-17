import { useCallback, useEffect } from 'react';
import type {
  PaginatorState,
  PollVoteResponseData,
  PollVotesPaginator,
} from 'stream-chat';

import { useFirstPageLoadRetry } from '../../ListStates/hooks';
import { getFirstPageLoadError } from '../../ListStates/utils';
import { usePollContext, useTranslationContext } from '../../../context';
import { useStateStore } from '../../../store';

const NO_VOTES: PollVoteResponseData[] = [];

const paginatorStateSelector = (state: PaginatorState<PollVoteResponseData>) => ({
  firstPageLoadError: getFirstPageLoadError(state),
  hasMoreTail: state.hasMoreTail,
  isLoading: state.isLoading,
  items: state.items,
  lastQueryError: state.lastQueryError,
});

export const usePollVotesPaginator = (
  paginator: PollVotesPaginator,
  loadedMessage: string,
) => {
  const { poll } = usePollContext();
  const { t } = useTranslationContext();

  const { firstPageLoadError, hasMoreTail, isLoading, items, lastQueryError } =
    useStateStore(paginator.state, paginatorStateSelector);
  const firstPageLoadRetry = useFirstPageLoadRetry({
    failedMessage: t('listStates.loadError.text', "Couldn't load the list"),
    firstPageLoadError,
    loadedMessage,
    paginator,
    reload: paginator.reload,
  });

  const loadMore = useCallback(async () => {
    await paginator.toTail();
  }, [paginator]);

  useEffect(() => poll.registerVotesPaginator(paginator), [paginator, poll]);

  useEffect(() => {
    paginator.toTail();
  }, [paginator]);

  return {
    error: lastQueryError,
    firstPageLoadRetry,
    hasNextPage: hasMoreTail,
    loading: isLoading,
    loadMore,
    votes: items ?? NO_VOTES,
  };
};
