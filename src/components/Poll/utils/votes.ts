import uniqBy from 'lodash.uniqby';
import { isVoteAnswer } from 'stream-chat';
import type { PollVoteResponseData } from 'stream-chat';

import { ManagedVoteType } from '../constants';

export const isVoteOfList = (
  vote: PollVoteResponseData,
  managedVoteType: ManagedVoteType,
  optionId?: string,
) =>
  managedVoteType === ManagedVoteType.Answer
    ? isVoteAnswer(vote)
    : !isVoteAnswer(vote) && vote.option_id === optionId;

export const addLoadedPageVotes = <T extends PollVoteResponseData>(
  votes: T[],
  pageVotes: T[],
) => {
  const votesWithPage = uniqBy([...votes, ...pageVotes], 'id');
  return votesWithPage.length === votes.length ? votes : votesWithPage;
};

export const removeVote = <T extends PollVoteResponseData>(
  votes: T[],
  voteId: string,
) => {
  const remainingVotes = votes.filter(({ id }) => id !== voteId);
  return remainingVotes.length === votes.length ? votes : remainingVotes;
};

export const putVoteFirst = <T extends PollVoteResponseData>(votes: T[], vote: T) => {
  const votesWithVoteFirst = [vote, ...removeVote(votes, vote.id)];
  return votesWithVoteFirst;
};
