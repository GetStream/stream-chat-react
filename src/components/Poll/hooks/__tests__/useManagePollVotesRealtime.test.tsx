import React from 'react';
import type { PropsWithChildren } from 'react';
import { act, renderHook } from '@testing-library/react';
import { StateStore } from '@stream-io/state-store';
import { Poll } from 'stream-chat';
import type {
  Event,
  PollResponseData,
  PollVoteResponseData,
  StreamChat,
} from 'stream-chat';

import { useManagePollVotesRealtime } from '../useManagePollVotesRealtime';
import { ManagedVoteType } from '../../constants';
import { ChatProvider, PollProvider } from '../../../../context';
import type {
  CursorPaginatorState,
  CursorPaginatorStateStore,
} from '../../../InfiniteScrollPaginator/hooks/useCursorPaginator';
import {
  generatePoll,
  generatePollVoteCastedEvent,
  generateUser,
  getTestClientWithUser,
  mockChatContext,
} from '../../../../mock-builders';

type VoteEventType = 'poll.vote_casted' | 'poll.vote_changed' | 'poll.vote_removed';

const pollData = generatePoll();
const [option, otherOption] = pollData.options;
const otherPollId = 'other-poll';

const vote = {
  created_at: '2024-10-22T15:58:27.756166Z',
  id: 'vote-1',
  option_id: option.id,
  poll_id: pollData.id,
  updated_at: '2024-10-22T15:58:27.756166Z',
  user: { id: 'voter', name: 'Voting User' },
  user_id: 'voter',
} as unknown as PollVoteResponseData;

const answer = {
  answer_text: 'Pizza, obviously',
  created_at: '2024-10-22T15:58:27.756166Z',
  id: 'answer-1',
  is_answer: true,
  poll_id: pollData.id,
  updated_at: '2024-10-22T15:58:27.756166Z',
  user: { id: 'commenter', name: 'Commenter' },
  user_id: 'commenter',
} as unknown as PollVoteResponseData;

const createPaginatorState = (
  items: PollVoteResponseData[] = [],
): CursorPaginatorStateStore<PollVoteResponseData> =>
  new StateStore<CursorPaginatorState<PollVoteResponseData>>({
    hasNextPage: true,
    items,
    latestPageItems: [],
    loading: false,
  });

const createVoteEvent = (
  type: VoteEventType,
  pollVote: PollVoteResponseData,
  poll: PollResponseData,
) => ({ ...generatePollVoteCastedEvent(), poll, poll_vote: pollVote, type }) as Event;

const dispatchVoteEvent = (
  client: StreamChat,
  type: VoteEventType,
  pollVote: PollVoteResponseData,
  poll: PollResponseData = pollData,
) => {
  act(() => {
    client.dispatchEvent(createVoteEvent(type, pollVote, poll));
  });
};

const renderVotesHook = async ({
  cursorPaginatorState = createPaginatorState(),
  managedVoteType,
  optionId,
}: {
  cursorPaginatorState?: CursorPaginatorStateStore<PollVoteResponseData>;
  managedVoteType: ManagedVoteType;
  optionId?: string;
}) => {
  const client = await getTestClientWithUser(generateUser());
  const poll = new Poll({ client, poll: pollData });
  const renderSpy = vi.fn();

  const wrapper = ({ children }: PropsWithChildren) => (
    <ChatProvider value={mockChatContext({ client })}>
      <PollProvider poll={poll}>{children}</PollProvider>
    </ChatProvider>
  );

  const hook = renderHook(
    ({ paginatorState }) => {
      renderSpy();
      return useManagePollVotesRealtime(managedVoteType, paginatorState, optionId);
    },
    { initialProps: { paginatorState: cursorPaginatorState }, wrapper },
  );

  return { ...hook, client, renderSpy };
};

const listedIds = (votes: PollVoteResponseData[]) => votes.map(({ id }) => id);

describe('useManagePollVotesRealtime', () => {
  it('does not list an answer cast in another poll', async () => {
    const { client, result } = await renderVotesHook({
      managedVoteType: ManagedVoteType.Answer,
    });

    dispatchVoteEvent(
      client,
      'poll.vote_casted',
      { ...answer, poll_id: otherPollId },
      generatePoll({ id: otherPollId }),
    );

    expect(result.current).toEqual([]);
  });

  it('lists an answer cast in its own poll', async () => {
    const { client, result } = await renderVotesHook({
      managedVoteType: ManagedVoteType.Answer,
    });

    dispatchVoteEvent(client, 'poll.vote_casted', answer);

    expect(listedIds(result.current)).toEqual([answer.id]);
  });

  it('moves a changed vote from the old option list to the new option list', async () => {
    const oldOptionList = await renderVotesHook({
      cursorPaginatorState: createPaginatorState([vote]),
      managedVoteType: ManagedVoteType.Vote,
      optionId: option.id,
    });
    const newOptionList = await renderVotesHook({
      managedVoteType: ManagedVoteType.Vote,
      optionId: otherOption.id,
    });
    const changedVote = { ...vote, option_id: otherOption.id };

    dispatchVoteEvent(oldOptionList.client, 'poll.vote_changed', changedVote);
    dispatchVoteEvent(newOptionList.client, 'poll.vote_changed', changedVote);

    expect(oldOptionList.result.current).toEqual([]);
    expect(listedIds(newOptionList.result.current)).toEqual([vote.id]);
  });

  it('removes a vote from the vote list when it changes into an answer with the same id', async () => {
    const { client, result } = await renderVotesHook({
      cursorPaginatorState: createPaginatorState([vote]),
      managedVoteType: ManagedVoteType.Vote,
      optionId: option.id,
    });

    dispatchVoteEvent(client, 'poll.vote_changed', {
      ...vote,
      answer_text: 'Changed my mind',
      is_answer: true,
    });

    expect(result.current).toEqual([]);
  });

  it('removes an answer from the answer list when it changes into a vote with the same id', async () => {
    const { client, result } = await renderVotesHook({
      cursorPaginatorState: createPaginatorState([answer]),
      managedVoteType: ManagedVoteType.Answer,
    });

    dispatchVoteEvent(client, 'poll.vote_changed', {
      ...answer,
      answer_text: undefined,
      is_answer: false,
      option_id: option.id,
    });

    expect(result.current).toEqual([]);
  });

  it('puts a vote cast again first without duplicating it', async () => {
    const olderVote = { ...vote, id: 'vote-0' };
    const { client, result } = await renderVotesHook({
      cursorPaginatorState: createPaginatorState([olderVote, vote]),
      managedVoteType: ManagedVoteType.Vote,
      optionId: option.id,
    });

    dispatchVoteEvent(client, 'poll.vote_casted', vote);

    expect(listedIds(result.current)).toEqual([vote.id, olderVote.id]);
  });

  it('removes a removed vote from the list', async () => {
    const { client, result } = await renderVotesHook({
      cursorPaginatorState: createPaginatorState([vote]),
      managedVoteType: ManagedVoteType.Vote,
      optionId: option.id,
    });

    dispatchVoteEvent(client, 'poll.vote_removed', vote);

    expect(result.current).toEqual([]);
  });

  it('keeps the same list and does not re-render when a vote that is not listed is removed', async () => {
    const { client, renderSpy, result } = await renderVotesHook({
      cursorPaginatorState: createPaginatorState([vote]),
      managedVoteType: ManagedVoteType.Vote,
      optionId: option.id,
    });
    const listBeforeEvent = result.current;
    const rendersBeforeEvent = renderSpy.mock.calls.length;

    dispatchVoteEvent(client, 'poll.vote_removed', { ...vote, id: 'unlisted-vote' });

    expect(result.current).toBe(listBeforeEvent);
    expect(renderSpy).toHaveBeenCalledTimes(rendersBeforeEvent);
  });

  it('keeps the same list and does not re-render when a vote of another poll is cast', async () => {
    const { client, renderSpy, result } = await renderVotesHook({
      cursorPaginatorState: createPaginatorState([vote]),
      managedVoteType: ManagedVoteType.Vote,
      optionId: option.id,
    });
    const listBeforeEvent = result.current;
    const rendersBeforeEvent = renderSpy.mock.calls.length;

    dispatchVoteEvent(
      client,
      'poll.vote_casted',
      { ...vote, id: 'vote-2', poll_id: otherPollId },
      generatePoll({ id: otherPollId }),
    );

    expect(result.current).toBe(listBeforeEvent);
    expect(renderSpy).toHaveBeenCalledTimes(rendersBeforeEvent);
  });

  it('lists a realtime vote once when a loaded page contains it too', async () => {
    const cursorPaginatorState = createPaginatorState();
    const pageVote = { ...vote, id: 'vote-0' };
    const { client, result } = await renderVotesHook({
      cursorPaginatorState,
      managedVoteType: ManagedVoteType.Vote,
      optionId: option.id,
    });

    dispatchVoteEvent(client, 'poll.vote_casted', vote);
    act(() => {
      cursorPaginatorState.partialNext({
        items: [vote, pageVote],
        latestPageItems: [vote, pageVote],
      });
    });

    expect(listedIds(result.current)).toEqual([vote.id, pageVote.id]);
  });

  it('shows the items of a new paginator state and drops the realtime votes of the old list', async () => {
    const newPageVote = { ...vote, id: 'vote-from-new-query' };
    const { client, rerender, result } = await renderVotesHook({
      managedVoteType: ManagedVoteType.Vote,
      optionId: option.id,
    });

    dispatchVoteEvent(client, 'poll.vote_casted', vote);
    rerender({ paginatorState: createPaginatorState([newPageVote]) });

    expect(listedIds(result.current)).toEqual([newPageVote.id]);
  });

  it('lists the first page loaded into a new paginator state', async () => {
    const { rerender, result } = await renderVotesHook({
      managedVoteType: ManagedVoteType.Vote,
      optionId: option.id,
    });
    const newPaginatorState = createPaginatorState();

    rerender({ paginatorState: newPaginatorState });
    act(() => {
      newPaginatorState.partialNext({ items: [vote], latestPageItems: [vote] });
    });

    expect(listedIds(result.current)).toEqual([vote.id]);
  });

  it('adds realtime votes to the list of a new paginator state', async () => {
    const newPageVote = { ...vote, id: 'vote-from-new-query' };
    const { client, rerender, result } = await renderVotesHook({
      managedVoteType: ManagedVoteType.Vote,
      optionId: option.id,
    });

    rerender({ paginatorState: createPaginatorState([newPageVote]) });
    dispatchVoteEvent(client, 'poll.vote_casted', vote);

    expect(listedIds(result.current)).toEqual([vote.id, newPageVote.id]);
  });
});
