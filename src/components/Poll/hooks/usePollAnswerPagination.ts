import { useMemo, useState } from 'react';
import type { PollAnswersQueryParams } from 'stream-chat';

import { usePollVotesPaginator } from './usePollVotesPaginator';
import { usePollContext, useTranslationContext } from '../../../context';

type UsePollAnswerPaginationParams = {
  paginationParams?: PollAnswersQueryParams;
};

/**
 * Pages through the comments of the poll in `PollContext`, the most recently written or edited
 * first (`paginationParams.sort` breaks ties), and adds, updates and removes the comments that
 * match `paginationParams.filter` in realtime. The list starts at the newest page: of
 * `paginationParams.options` only `limit` is read. Every page uses the `paginationParams` the list
 * mounted with; to start over with other params, give the component that calls the hook a new
 * `key`.
 */
export const usePollAnswerPagination = ({
  paginationParams,
}: UsePollAnswerPaginationParams = {}) => {
  const { poll } = usePollContext();
  const { t } = useTranslationContext();

  const [queryParams] = useState(paginationParams);

  const paginator = useMemo(
    () =>
      poll.createAnswersPaginator({
        filter: queryParams?.filter,
        paginatorOptions: { pageSize: queryParams?.options?.limit },
        sort: queryParams?.sort,
      }),
    [poll, queryParams],
  );

  const { votes: answers, ...pagination } = usePollVotesPaginator(
    paginator,
    t('poll.answerList.loaded.text', 'Comments loaded'),
  );

  return { answers, ...pagination };
};
