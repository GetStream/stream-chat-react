import { useCallback, useState } from 'react';
import type { PollOptionVotesQueryParams } from 'stream-chat';

import { usePollVotesPaginator } from './usePollVotesPaginator';
import { useChatContext, usePollContext, useTranslationContext } from '../../../context';

type UsePollOptionVotesPaginationParams = {
  paginationParams: PollOptionVotesQueryParams;
};

/**
 * Pages through the votes for the option of the poll in `PollContext` that
 * `paginationParams.filter.option_id` names, ordered by `paginationParams.sort` (newest first by
 * default), and adds, moves and removes the votes that match `paginationParams.filter` in realtime. The list
 * starts at the newest page: of `paginationParams.options` only `limit` is read. Every page uses
 * the `paginationParams` the list mounted with; to start over with other params, give the
 * component that calls the hook a new `key`.
 */
export const usePollOptionVotesPagination = ({
  paginationParams,
}: UsePollOptionVotesPaginationParams) => {
  const { client } = useChatContext();
  const { poll } = usePollContext();
  const { t } = useTranslationContext();

  const [queryParams] = useState(paginationParams);

  const createList = useCallback(
    () =>
      client.polls.createOptionVotesPaginator({
        filter: queryParams.filter,
        paginatorOptions: { pageSize: queryParams.options?.limit },
        pollId: poll.id,
        sort: queryParams.sort,
      }),
    [client, poll.id, queryParams],
  );

  return usePollVotesPaginator(
    createList,
    t('poll.optionVotes.loaded.text', 'Votes loaded'),
  );
};
