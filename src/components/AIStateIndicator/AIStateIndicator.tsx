import React from 'react';
import { AIStates } from 'stream-chat';
import type { AIState, Channel } from 'stream-chat';

import { useAIState } from './hooks/useAIState';

import { useTranslationContext } from '../../context';
import { useResolvedChannel } from '../../context/useContextChannel';

export type AIStateIndicatorProps = {
  /**
   * Channel whose AI state to show. Defaults to the channel of the surrounding `Thread` or
   * `Channel`; pass it to render the indicator outside them.
   */
  channel?: Channel;
};

/**
 * Shows "Thinking..." or "Generating..." while the channel's AI state is thinking or generating, in
 * a polite status region of its own that stays mounted and is empty otherwise. Throws when it gets
 * no `channel` and has no surrounding `Thread` or `Channel`.
 */
export const AIStateIndicator = ({
  channel: channelFromProps,
}: AIStateIndicatorProps) => {
  const { t } = useTranslationContext();
  const channel = useResolvedChannel(channelFromProps);
  const { aiState } = useAIState(channel);
  const allowedStates: Partial<Record<AIState, string>> = {
    [AIStates.Thinking]: t('aiState.indicator.thinking.label', 'Thinking...'),
    [AIStates.Generating]: t('aiState.indicator.generating.label', 'Generating...'),
  };

  const label = allowedStates[aiState];

  return (
    <div aria-atomic='true' aria-live='polite' role='status'>
      {label && (
        <div className='str-chat__ai-state-indicator-container'>
          <p className='str-chat__ai-state-indicator-text'>{label}</p>
        </div>
      )}
    </div>
  );
};
