import { useMemo } from 'react';

import { useChannel, useMessageContext } from '../../../context';
import { useIsRenderedAsThreadParent, useMessagePermissions } from '../../Message/hooks';
import {
  ACTIONS_NOT_WORKING_IN_THREAD,
  isMessageBounced,
  isMessageDeleted,
  isMessageErrorRetryable,
  isNetworkSendFailure,
} from '../../Message/utils';

import type {
  MessageActionSetItem,
  MessageActionVisibilityFilterParams,
} from '../MessageActions';
import type { ChannelConfig } from 'stream-chat';
import { useStateStore } from '../../../store';

const channelConfigSelector = ({ replies, userMessageReminders }: ChannelConfig) => ({
  repliesEnabled: replies.enabled,
  userMessageRemindersEnabled: userMessageReminders.enabled,
});

/**
 * Filters a message action set by the user's capabilities, the features enabled on the server,
 * whether the message is a thread reply, and the message type and status (including soft-deleted
 * and failed messages). An action these allow still shows only while its own `isVisible` holds,
 * which is checked on every render.
 *
 * @param messageActionSet - Actions to filter.
 * @param disable - Skips the checks above when true, leaving only each action's `isVisible`.
 * Defaults to false.
 * @returns The actions that apply to the message, none for bounced, system, ephemeral, sending or
 * typeless messages, or for the parent message of the thread it is rendered in.
 */
export const useBaseMessageActionSetFilter = (
  messageActionSet: MessageActionSetItem[],
  disable = false,
) => {
  const channel = useChannel();
  const { message } = useMessageContext();
  const isThreadParent = useIsRenderedAsThreadParent();
  const { repliesEnabled, userMessageRemindersEnabled } = useStateStore(
    channel.configState,
    channelConfigSelector,
  );
  const messageIsDeleted = isMessageDeleted(message);
  const {
    canBlockUser,
    canDelete,
    canEdit,
    canFlag,
    canMarkUnread,
    canMute,
    canPin,
    canQuote,
    canReact,
    canReply,
    canSendMessage,
    isMyMessage,
  } = useMessagePermissions(message);
  const isMessageThreadReply = typeof message.parent_id === 'string';
  const isBounced = isMessageBounced(message);
  const allowRetry = isMessageErrorRetryable(message);
  const hasNetworkSendFailure = isNetworkSendFailure(message);

  const allowedActions = useMemo(() => {
    if (disable) return messageActionSet;

    // These messages get no actions.
    if (
      isBounced ||
      isThreadParent ||
      !message.type ||
      message.type === 'system' ||
      message.type === 'ephemeral' ||
      message.status === 'sending'
    )
      return [];

    return messageActionSet.filter((action) => {
      if (action.placement === 'quick-dropdown-toggle') return true;

      const type = action.type;

      // Thread replies do not support some actions.
      if (ACTIONS_NOT_WORKING_IN_THREAD.includes(type) && isMessageThreadReply)
        return false;

      // A failed message keeps only the resend, edit and delete actions that apply to it.
      if (message.error) {
        return (
          (type === 'resendMessage' && canSendMessage && allowRetry) ||
          (type === 'edit' && hasNetworkSendFailure) ||
          (type === 'delete' && !messageIsDeleted && hasNetworkSendFailure)
        );
      }

      if (
        type === 'resendMessage' ||
        (type === 'blockUser' && !canBlockUser) ||
        (type === 'delete' && (!canDelete || messageIsDeleted)) ||
        (type === 'edit' && !canEdit) ||
        (type === 'flag' && !canFlag) ||
        (type === 'markUnread' && !canMarkUnread) ||
        (type === 'mute' && !canMute) ||
        (type === 'pin' && !canPin) ||
        (type === 'quote' && !canQuote) ||
        (type === 'react' && !canReact) ||
        (type === 'reply' && (!canReply || !repliesEnabled)) ||
        (type === 'remindMe' && !userMessageRemindersEnabled) ||
        (type === 'saveForLater' && !userMessageRemindersEnabled)
      )
        return false;

      return true;
    });
  }, [
    allowRetry,
    canBlockUser,
    canDelete,
    canEdit,
    canFlag,
    canMarkUnread,
    canMute,
    canPin,
    canQuote,
    canReact,
    canReply,
    canSendMessage,
    repliesEnabled,
    userMessageRemindersEnabled,
    isBounced,
    isThreadParent,
    messageIsDeleted,
    isMessageThreadReply,
    message,
    disable,
    hasNetworkSendFailure,
    messageActionSet,
  ]);

  // The actions' own `isVisible` rules run on every render, outside the memo above: a rule may
  // depend on the clock (a channel type's message edit window, say), and the menu re-renders when it
  // opens, so a rule that changed while the message was on screen applies by then. The mask keeps the
  // returned array the same while the result is.
  const visibilityFilterParams: MessageActionVisibilityFilterParams = {
    channel,
    isMyMessage,
    isThreadReply: isMessageThreadReply,
    message,
  };
  const visibilityMask = allowedActions
    .map((action) =>
      action.placement === 'quick-dropdown-toggle' ||
      !action.isVisible ||
      action.isVisible(visibilityFilterParams)
        ? '1'
        : '0',
    )
    .join('');

  return useMemo(
    () => allowedActions.filter((_, index) => visibilityMask[index] === '1'),
    [allowedActions, visibilityMask],
  );
};
