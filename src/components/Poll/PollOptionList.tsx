import clsx from 'clsx';
import type React from 'react';
import { useCallback, useState } from 'react';
import { PollAction } from './PollActions/PollAction';
import { PollOptionSelector as DefaultPollOptionSelector } from './PollOptionSelector';
import { useStateStore } from '../../store';
import {
  useComponentContext,
  usePollContext,
  useTranslationContext,
} from '../../context';
import type { PollOptionResponseData, PollState } from 'stream-chat';
import { PollOptionsFullList as DefaultPollOptionsFullList } from './PollActions/PollOptionsFullList';

type PollStateSelectorReturnValue = { options: PollOptionResponseData[] };

const pollStateSelector = (nextValue: PollState): PollStateSelectorReturnValue => ({
  options: nextValue.options,
});

export type PollOptionListProps = {
  optionsDisplayCount?: number;
  PollOptionsFullList?: React.ComponentType;
};

export const PollOptionList = ({
  optionsDisplayCount,
  PollOptionsFullList = DefaultPollOptionsFullList,
}: PollOptionListProps) => {
  const { PollOptionSelector = DefaultPollOptionSelector } = useComponentContext();
  const { t } = useTranslationContext();
  const { poll } = usePollContext();
  const { options } = useStateStore(poll.state, pollStateSelector);
  const [viewAllOptionsOpen, setViewAllOptionsOpen] = useState(false);
  const closeViewAllOptions = useCallback(() => setViewAllOptionsOpen(false), []);
  const openViewAllOptions = useCallback(() => setViewAllOptionsOpen(true), []);

  const hiddenOptionsCount =
    typeof optionsDisplayCount === 'number' ? options.length - optionsDisplayCount : 0;

  return (
    <>
      <div
        className={clsx('str-chat__poll-option-list', {
          'str-chat__poll-option-list--full': typeof optionsDisplayCount === 'undefined',
        })}
      >
        {options.slice(0, optionsDisplayCount ?? options.length).map((option) => (
          <PollOptionSelector
            displayAvatarCount={3}
            key={`poll-option-${option.id}`}
            option={option}
          />
        ))}
      </div>
      {hiddenOptionsCount > 0 && (
        <PollAction
          buttonText={t('poll.optionList.moreOptions.label', {
            count: hiddenOptionsCount,
            defaultValue_one: '+{{count}} more option',
            defaultValue_other: '+{{count}} more options',
          })}
          closeModal={closeViewAllOptions}
          isAdditionalAction
          modalClassName='str-chat__poll-action-modal'
          modalIsOpen={viewAllOptionsOpen}
          openModal={openViewAllOptions}
        >
          <PollOptionsFullList />
        </PollAction>
      )}
    </>
  );
};
