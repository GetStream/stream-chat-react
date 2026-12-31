import { useCallback, useState } from 'react';
import type { PollAnswersQueryParams } from 'stream-chat';

import { usePollVotesPaginator } from './usePollVotesPaginator';
import { useChatContext, usePollContext, useTranslationContext } from '../../../context';

type UsePollAnswerPaginationParams = {
  paginationParams?: PollAnswersQueryParams;
};

/**
 * Pages through the comments of the poll in `PollContext`, ordered by `paginationParams.sort`
 * (the most recently written or edited first by default), and adds, updates and removes the comments that
 * match `paginationParams.filter` in realtime. The list starts at the newest page: of
 * `paginationParams.options` only `limit` is read. Every page uses the `paginationParams` the list
 * mounted with; to start over with other params, give the component that calls the hook a new
 * `key`.
 */
export const usePollAnswerPagination = ({
  paginationParams,
}: UsePollAnswerPaginationParams = {}) => {
  const { client } = useChatContext();
  const { poll } = usePollContext();
  const { t } = useTranslationContext();

  const [queryParams] = useState(paginationParams);

  const createList = useCallback(
    () =>
      client.polls.createAnswersPaginator({
        filter: queryParams?.filter,
        paginatorOptions: { pageSize: queryParams?.options?.limit },
        pollId: poll.id,
        sort: queryParams?.sort,
      }),
    [client, poll.id, queryParams],
  );

  const { votes: answers, ...pagination } = usePollVotesPaginator(
    createList,
    t('poll.answerList.loaded.text', 'Comments loaded'),
  );

  return { answers, ...pagination };
};
