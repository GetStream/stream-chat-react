import { useCallback, useEffect, useState } from 'react';
import type { EventPayload, PollVoteResponseData } from 'stream-chat';

import { useChatContext, usePollContext } from '../../../context';
import {
  addLoadedPageVotes,
  isVoteOfList,
  putVoteFirst,
  removeVote,
} from '../utils/votes';
import type { ManagedVoteType } from '../constants';
import type {
  CursorPaginatorState,
  CursorPaginatorStateStore,
} from '../../InfiniteScrollPaginator/hooks/useCursorPaginator';

type VotesOfList<T> = {
  cursorPaginatorState: CursorPaginatorStateStore<T>;
  votes: T[];
};

type VoteEvent = EventPayload<
  'poll.vote_casted' | 'poll.vote_changed' | 'poll.vote_removed'
>;

const getVotesOfList = <T>(
  votesOfList: VotesOfList<T>,
  cursorPaginatorState: CursorPaginatorStateStore<T>,
) =>
  votesOfList.cursorPaginatorState === cursorPaginatorState
    ? votesOfList.votes
    : cursorPaginatorState.getLatestValue().items;

export function useManagePollVotesRealtime<
  T extends PollVoteResponseData = PollVoteResponseData,
>(
  managedVoteType: ManagedVoteType,
  cursorPaginatorState: CursorPaginatorStateStore<T>,
  optionId?: string,
) {
  const { client } = useChatContext();
  const { poll } = usePollContext();

  const [votesOfList, setVotesOfList] = useState<VotesOfList<T>>(() => ({
    cursorPaginatorState,
    votes: cursorPaginatorState.getLatestValue().items,
  }));

  const votesInRealtime = getVotesOfList(votesOfList, cursorPaginatorState);

  const updateVotes = useCallback(
    (update: (votes: T[]) => T[]) =>
      setVotesOfList((current) => {
        const votes = getVotesOfList(current, cursorPaginatorState);
        const nextVotes = update(votes);
        const isUnchanged =
          current.cursorPaginatorState === cursorPaginatorState && nextVotes === votes;
        return isUnchanged ? current : { cursorPaginatorState, votes: nextVotes };
      }),
    [cursorPaginatorState],
  );

  useEffect(
    () =>
      cursorPaginatorState.subscribeWithSelector(
        (state: CursorPaginatorState<T>) => [state.latestPageItems],
        // A vote that arrived in realtime before its page loaded is listed once.
        ([latestPageItems]) =>
          updateVotes((votes) => addLoadedPageVotes(votes, latestPageItems)),
      ),
    [cursorPaginatorState, updateVotes],
  );

  useEffect(() => {
    const handleVoteEvent = ({ poll_vote: vote, type }: VoteEvent) => {
      if (vote.poll_id !== poll.id) return;

      const isListedVote =
        type !== 'poll.vote_removed' && isVoteOfList(vote, managedVoteType, optionId);
      updateVotes((votes) =>
        isListedVote ? putVoteFirst(votes, vote as T) : removeVote(votes, vote.id),
      );
    };

    const voteCastedSubscription = client.on('poll.vote_casted', handleVoteEvent);
    const voteRemovedSubscription = client.on('poll.vote_removed', handleVoteEvent);
    const voteChangedSubscription = client.on('poll.vote_changed', handleVoteEvent);

    return () => {
      voteCastedSubscription.unsubscribe();
      voteRemovedSubscription.unsubscribe();
      voteChangedSubscription.unsubscribe();
    };
  }, [client, managedVoteType, optionId, poll, updateVotes]);

  return votesInRealtime;
}
