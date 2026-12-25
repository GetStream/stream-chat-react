import clsx from 'clsx';
import type React from 'react';
import { useCallback, useMemo } from 'react';
import type {
  PollOptionResponseData,
  PollState,
  PollVoteResponseData,
} from 'stream-chat';
import { isVoteAnswer } from 'stream-chat';
import { AvatarStack as DefaultAvatarStack } from '../Avatar';
import { extractDisplayInfo as defaultExtractDisplayInfo } from '../Avatar/utils';
import {
  useChannel,
  useComponentContext,
  useMessageContext,
  usePollContext,
  useTranslationContext,
} from '../../context';
import { useStateStore } from '../../store';
import { Checkbox } from '../Form';
import { useChannelCapabilities } from '../Channel/hooks/useChannelCapabilities';
import { usePollTextTranslation } from './hooks';

type AmountBarProps = {
  amount: number;
  className?: string;
};

export const AmountBar = ({ amount, className }: AmountBarProps) => (
  <div
    aria-hidden='true'
    className={clsx('str-chat__amount-bar', className)}
    data-testid='amount-bar'
    style={
      {
        '--str-chat__amount-bar-fulfillment': amount + '%',
      } as React.CSSProperties
    }
  />
);

type PollStateSelectorReturnValue = {
  is_closed: boolean | undefined;
  latest_votes_by_option: Record<string, PollVoteResponseData[]>;
  maxVotedOptionIds: string[];
  ownVotesByOptionId: Record<string, PollVoteResponseData>;
  vote_counts_by_option: Record<string, number>;
  voting_visibility: string | undefined;
};
const pollStateSelector = (nextValue: PollState): PollStateSelectorReturnValue => ({
  is_closed: nextValue.is_closed,
  latest_votes_by_option: nextValue.latest_votes_by_option,
  maxVotedOptionIds: nextValue.maxVotedOptionIds,
  ownVotesByOptionId: nextValue.ownVotesByOptionId,
  vote_counts_by_option: nextValue.vote_counts_by_option,
  voting_visibility: nextValue.voting_visibility,
});

export type PollOptionSelectorProps = {
  option: PollOptionResponseData;
  displayAvatarCount?: number;
  voteCountVerbose?: boolean;
};

export const PollOptionSelector = ({
  displayAvatarCount,
  option,
  voteCountVerbose,
}: PollOptionSelectorProps) => {
  const channel = useChannel();
  const { t } = useTranslationContext();
  const channelCapabilities = useChannelCapabilities({ channel });
  const { message } = useMessageContext();
  const translate = usePollTextTranslation();
  const {
    AvatarStack = DefaultAvatarStack,
    extractDisplayInfo = defaultExtractDisplayInfo,
  } = useComponentContext();
  const { poll } = usePollContext();
  const {
    is_closed,
    latest_votes_by_option,
    maxVotedOptionIds,
    ownVotesByOptionId,
    vote_counts_by_option,
    voting_visibility,
  } = useStateStore(poll.state, pollStateSelector);

  const canCastVote = channelCapabilities.has('cast-poll-vote') && !is_closed;
  const isInteractive = !!canCastVote;
  const isSelected = !!ownVotesByOptionId[option.id];
  const winningOptionCount = maxVotedOptionIds[0]
    ? vote_counts_by_option[maxVotedOptionIds[0]]
    : 0;

  const toggleVote = useCallback(() => {
    if (!canCastVote) return;
    const haveVotedForTheOption = !!ownVotesByOptionId[option.id];
    return haveVotedForTheOption
      ? poll.removeVote(ownVotesByOptionId[option.id].id, message.id)
      : poll.castVote(option.id, message.id);
  }, [canCastVote, message.id, option.id, ownVotesByOptionId, poll]);

  const avatarDisplayInfo = useMemo(
    () =>
      latest_votes_by_option?.[option.id] &&
      (latest_votes_by_option[option.id] as PollVoteResponseData[])
        .filter((vote) => !!vote.user && !isVoteAnswer(vote))
        .slice(0, displayAvatarCount)
        .map(extractDisplayInfo),
    [displayAvatarCount, extractDisplayInfo, latest_votes_by_option, option.id],
  );

  return (
    <div
      aria-pressed={isInteractive ? isSelected : undefined}
      className={clsx('str-chat__poll-option', {
        'str-chat__poll-option--votable': canCastVote,
      })}
      key={`base-poll-option-${option.id}`}
      onClick={isInteractive ? toggleVote : undefined}
      onKeyDown={
        isInteractive
          ? (event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault();
              // a held key would toggle the vote on every auto-repeat
              if (event.repeat) return;
              toggleVote();
            }
          : undefined
      }
      role={isInteractive ? 'button' : undefined}
      tabIndex={isInteractive ? 0 : undefined}
    >
      {canCastVote && <Checkbox checked={isSelected} />}
      <div className='str-chat__poll-option-data'>
        <p className='str-chat__poll-option-text'>
          {translate(option.text, option.text_i18n)}
        </p>
        <div className='str-chat__poll-option-votes'>
          {displayAvatarCount && voting_visibility === 'public' && (
            <div className='str-chat__poll-option-voters'>
              <AvatarStack displayInfo={avatarDisplayInfo} size='xs' />
            </div>
          )}
          <div className='str-chat__poll-option-vote-count'>
            {voteCountVerbose
              ? t('poll.optionVotes.votes.text', {
                  count: vote_counts_by_option[option.id] ?? 0,
                  defaultValue_one: '{{count}} vote',
                  defaultValue_other: '{{count}} votes',
                })
              : (vote_counts_by_option[option.id] ?? 0)}
          </div>
        </div>
      </div>
      <AmountBar
        amount={
          (winningOptionCount &&
            (vote_counts_by_option[option.id] ?? 0) / winningOptionCount) * 100
        }
        className={clsx('str-chat__poll-option__votes-bar', {
          'str-chat__poll-option__votes-bar--winner':
            is_closed &&
            maxVotedOptionIds.length === 1 &&
            maxVotedOptionIds[0] === option.id,
        })}
      />
    </div>
  );
};
