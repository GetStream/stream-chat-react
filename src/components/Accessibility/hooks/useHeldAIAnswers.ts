import { useEffect, useRef } from 'react';
import { AIStates, formatMessage } from 'stream-chat';
import type {
  AIState,
  Channel,
  EventPayload,
  LocalMessage,
  MessagePaginator,
  MessageResponse,
} from 'stream-chat';

import { useStableCallback } from '../../../utils/useStableCallback';
import type { ChatContextValue } from '../../../context/ChatContext';

const ENDED_AI_STATES: AIState[] = [AIStates.Error, AIStates.Idle, AIStates.Stop];

type AIIndicatorEvent = EventPayload<
  'ai_indicator.clear' | 'ai_indicator.stop' | 'ai_indicator.update'
>;

export type MessageAnnouncement = {
  isAnswerReady: boolean;
  sender: string;
};

type HeldAnswer = {
  isConfirmed: boolean;
  isRunning: boolean;
  sender: string;
};

type UseHeldAIAnswersParams = {
  activeThreadId?: string;
  channel?: Channel;
  getAnnouncementSender: (message: LocalMessage | MessageResponse) => string | undefined;
  isMessageAIGenerated?: ChatContextValue['isMessageAIGenerated'];
  messagePaginator?: MessagePaginator;
  onDrop: (messageIds: string[]) => void;
  onRelease: (announcements: MessageAnnouncement[]) => void;
};

const isAnswering = (aiState: AIState) => !ENDED_AI_STATES.includes(aiState);

const hasMessageContent = (message: LocalMessage | MessageResponse) =>
  !!message.text ||
  !!message.attachments?.length ||
  !!message.poll_id ||
  !!message.shared_location;

const getMessage = (channel: Channel, messageId: string) => {
  const message = channel.getClient().messageStore.get(messageId);
  return message?.type === 'deleted' ? undefined : message;
};

export const useHeldAIAnswers = ({
  activeThreadId,
  channel,
  getAnnouncementSender,
  isMessageAIGenerated,
  messagePaginator,
  onDrop,
  onRelease,
}: UseHeldAIAnswersParams) => {
  const heldAnswersRef = useRef(new Map<string, HeldAnswer>());

  const getEndedAnswerIds = useStableCallback(
    (runningChannel: Channel, event: AIIndicatorEvent) => {
      if ('message_id' in event && event.message_id) return [event.message_id];

      const heldIds = Array.from(heldAnswersRef.current.keys());
      const senderId = event.user?.id;
      const heldIdsOfSender = heldIds.filter(
        (id) => !!senderId && getMessage(runningChannel, id)?.user?.id === senderId,
      );
      return heldIdsOfSender.length ? heldIdsOfSender : heldIds;
    },
  );

  const releaseAnswers = useStableCallback(
    (runningChannel: Channel, answerIds: string[], isRunComplete: boolean) => {
      const heldAnswers = heldAnswersRef.current;
      const senders: string[] = [];

      answerIds.forEach((id) => {
        const heldAnswer = heldAnswers.get(id);
        if (!heldAnswer) return;

        const message = getMessage(runningChannel, id);
        const isAnnounceable = !!message && heldAnswer.isConfirmed;

        if (isAnnounceable && !hasMessageContent(message)) {
          heldAnswer.isRunning = false;
          return;
        }

        heldAnswers.delete(id);
        if (isAnnounceable) senders.push(heldAnswer.sender);
      });

      if (!senders.length) return;
      onRelease(senders.map((sender) => ({ isAnswerReady: isRunComplete, sender })));
    },
  );

  const holdRunningAnswer = useStableCallback(
    (runningChannel: Channel, listPaginator: MessagePaginator) => {
      const { aiState } = runningChannel.state.getLatestValue();
      const newestMessage = listPaginator.items?.at(-1);

      if (
        !newestMessage ||
        !isAnswering(aiState) ||
        !isMessageAIGenerated?.(newestMessage)
      ) {
        return;
      }

      const sender = getAnnouncementSender(newestMessage);
      if (sender === undefined) return;

      heldAnswersRef.current.set(newestMessage.id, {
        isConfirmed: false,
        isRunning: false,
        sender,
      });
    },
  );

  const holdIfPendingAIAnswer = useStableCallback(
    (message: MessageResponse, sender: string) => {
      const isHeld =
        !hasMessageContent(message) && !!isMessageAIGenerated?.(formatMessage(message));
      if (isHeld) {
        heldAnswersRef.current.set(message.id, {
          isConfirmed: true,
          isRunning: false,
          sender,
        });
      }
      return isHeld;
    },
  );

  useEffect(() => {
    if (!channel) return;

    const heldAnswers = heldAnswersRef.current;

    const handleAIIndicator = (event: AIIndicatorEvent) => {
      const { aiState } = channel.state.getLatestValue();

      if (!isAnswering(aiState)) {
        const endedAnswerIds = getEndedAnswerIds(channel, event);
        releaseAnswers(channel, endedAnswerIds, aiState === AIStates.Idle);
        return;
      }

      const heldAnswer = 'message_id' in event && heldAnswers.get(event.message_id);
      if (!heldAnswer) return;
      heldAnswer.isConfirmed = true;
      heldAnswer.isRunning = true;
    };
    const handleConnectionRecovered = () =>
      releaseAnswers(channel, Array.from(heldAnswers.keys()), false);
    const handleMessageUpdated = ({ message }: EventPayload<'message.updated'>) => {
      const heldAnswer = message && heldAnswers.get(message.id);
      if (!heldAnswer) return;

      heldAnswer.isConfirmed = true;

      const { aiState } = channel.state.getLatestValue();
      const isRunning = heldAnswer.isRunning || isAnswering(aiState);
      if (!isRunning) releaseAnswers(channel, [message.id], false);
    };

    const subscriptions = [
      channel.getClient().on('connection.recovered', handleConnectionRecovered),
      channel.on('ai_indicator.clear', handleAIIndicator),
      channel.on('ai_indicator.stop', handleAIIndicator),
      channel.on('ai_indicator.update', handleAIIndicator),
      channel.on('message.updated', handleMessageUpdated),
    ];

    if (messagePaginator) holdRunningAnswer(channel, messagePaginator);

    return () => {
      subscriptions.forEach((subscription) => subscription.unsubscribe());
      onDrop(Array.from(heldAnswers.keys()));
      heldAnswers.clear();
    };
  }, [
    activeThreadId,
    channel,
    getEndedAnswerIds,
    holdRunningAnswer,
    messagePaginator,
    onDrop,
    releaseAnswers,
  ]);

  return holdIfPendingAIAnswer;
};
