import { useCallback, useEffect, useState } from 'react';
import type { PaginatorState, PollVoteResponseData, PollVotesList } from 'stream-chat';

import { useFirstPageLoadRetry } from '../../ListStates/hooks';
import { getFirstPageLoadError } from '../../ListStates/utils';
import { useTranslationContext } from '../../../context';
import { useStateStore } from '../../../store';

const NO_VOTES: PollVoteResponseData[] = [];

const LIST_NOT_CREATED = {
  firstPageLoadError: undefined,
  hasMoreTail: true,
  isLoading: true,
  items: undefined,
  lastQueryError: undefined,
};

const isAwaitingFirstPage = ({
  items,
  lastQueryError,
}: PaginatorState<PollVoteResponseData>) => !items && !lastQueryError;

const paginatorStateSelector = (state: PaginatorState<PollVoteResponseData>) => ({
  firstPageLoadError: getFirstPageLoadError(state),
  hasMoreTail: state.hasMoreTail,
  isLoading: state.isLoading || isAwaitingFirstPage(state),
  items: state.items,
  lastQueryError: state.lastQueryError,
});

const reloadNothing = () => Promise.resolve();

export const usePollVotesPaginator = (
  createList: () => PollVotesList,
  loadedMessage: string,
) => {
  const { t } = useTranslationContext();

  const [createdList, setCreatedList] = useState<{
    createList: () => PollVotesList;
    paginator: PollVotesList['paginator'];
  }>();

  const paginator =
    createdList?.createList === createList ? createdList.paginator : undefined;

  const { firstPageLoadError, hasMoreTail, isLoading, items, lastQueryError } =
    useStateStore(paginator?.state, paginatorStateSelector) ?? LIST_NOT_CREATED;
  const firstPageLoadRetry = useFirstPageLoadRetry({
    failedMessage: t('listStates.loadError.text', "Couldn't load the list"),
    firstPageLoadError,
    loadedMessage,
    paginator: paginator ?? LIST_NOT_CREATED,
    reload: paginator?.reload ?? reloadNothing,
  });

  const loadMore = useCallback(async () => {
    await paginator?.toTail();
  }, [paginator]);

  useEffect(() => {
    const { paginator, unregister } = createList();
    setCreatedList({ createList, paginator });
    return unregister;
  }, [createList]);

  useEffect(() => {
    paginator?.toTail();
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
