import { generatePoll } from '../../../../mock-builders';
import { ManagedVoteType } from '../../constants';
import { addLoadedPageVotes, isVoteOfList, putVoteFirst, removeVote } from '../votes';

const poll = generatePoll();
const [optionA, optionB] = poll.options;
const [voteForA, otherVoteForA] = poll.latest_votes_by_option[optionA.id];
const [voteForB] = poll.latest_votes_by_option[optionB.id];
const [answer] = poll.latest_answers;

describe('isVoteOfList', () => {
  it('lists an answer in the answer list', () => {
    expect(isVoteOfList(answer, ManagedVoteType.Answer)).toBe(true);
  });

  it('does not list an option vote in the answer list', () => {
    expect(isVoteOfList(voteForA, ManagedVoteType.Answer)).toBe(false);
  });

  it('lists a vote for the option in that option vote list', () => {
    expect(isVoteOfList(voteForA, ManagedVoteType.Vote, optionA.id)).toBe(true);
  });

  it('does not list a vote for another option in the option vote list', () => {
    expect(isVoteOfList(voteForB, ManagedVoteType.Vote, optionA.id)).toBe(false);
  });

  it('does not list an answer in an option vote list', () => {
    expect(isVoteOfList(answer, ManagedVoteType.Vote, optionA.id)).toBe(false);
  });

  it('does not list an answer whose option id matches the option vote list', () => {
    const answerWithOptionId = { ...answer, option_id: optionA.id };

    expect(isVoteOfList(answerWithOptionId, ManagedVoteType.Vote, optionA.id)).toBe(
      false,
    );
  });
});

describe('addLoadedPageVotes', () => {
  it('appends the page votes after the listed votes', () => {
    expect(addLoadedPageVotes([voteForA], [otherVoteForA, voteForB])).toEqual([
      voteForA,
      otherVoteForA,
      voteForB,
    ]);
  });

  it('lists a vote that arrived in realtime before its page once, in its realtime position', () => {
    expect(addLoadedPageVotes([voteForB, voteForA], [voteForA, otherVoteForA])).toEqual([
      voteForB,
      voteForA,
      otherVoteForA,
    ]);
  });

  it('returns the same array for an empty page', () => {
    const votes = [voteForA];

    expect(addLoadedPageVotes(votes, [])).toBe(votes);
  });

  it('returns the same array for a page of listed votes only', () => {
    const votes = [voteForA, otherVoteForA];

    expect(addLoadedPageVotes(votes, [otherVoteForA])).toBe(votes);
  });
});

describe('removeVote', () => {
  it('removes the vote with the id', () => {
    expect(removeVote([voteForA, otherVoteForA, voteForB], otherVoteForA.id)).toEqual([
      voteForA,
      voteForB,
    ]);
  });

  it('returns the same array when no vote has the id', () => {
    const votes = [voteForA, voteForB];

    expect(removeVote(votes, otherVoteForA.id)).toBe(votes);
  });
});

describe('putVoteFirst', () => {
  it('puts a new vote before the listed votes', () => {
    expect(putVoteFirst([voteForA, otherVoteForA], voteForB)).toEqual([
      voteForB,
      voteForA,
      otherVoteForA,
    ]);
  });

  it('moves a listed vote to the front and lists it once', () => {
    expect(putVoteFirst([voteForA, otherVoteForA, voteForB], otherVoteForA)).toEqual([
      otherVoteForA,
      voteForA,
      voteForB,
    ]);
  });

  it('replaces the listed vote with its changed version', () => {
    const changedAnswer = { ...answer, answer_text: 'changed comment' };

    expect(putVoteFirst([voteForA, answer], changedAnswer)).toEqual([
      changedAnswer,
      voteForA,
    ]);
  });
});
