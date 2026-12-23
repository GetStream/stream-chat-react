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
  sender: string;
  senderId?: string;
};

type UnnamedEnding = {
  isRunComplete: boolean;
  senderId?: string;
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
  const runningAnswersRef = useRef(new Map<string, string>());
  const unnamedEndingsRef = useRef<UnnamedEnding[]>([]);

  const releaseAnswers = useStableCallback(
    (runningChannel: Channel, answerIds: string[], isRunComplete: boolean) => {
      const heldAnswers = heldAnswersRef.current;
      const senders: string[] = [];

      answerIds.forEach((id) => {
        runningAnswersRef.current.delete(id);

        const heldAnswer = heldAnswers.get(id);
        if (!heldAnswer) return;

        const message = getMessage(runningChannel, id);
        const isAnnounceable = !!message && heldAnswer.isConfirmed;
        if (isAnnounceable && !hasMessageContent(message)) return;

        heldAnswers.delete(id);
        if (isAnnounceable) senders.push(heldAnswer.sender);
      });

      if (!senders.length) return;
      onRelease(senders.map((sender) => ({ isAnswerReady: isRunComplete, sender })));
    },
  );

  const getAnswerIds = useStableCallback((senderId?: string) => {
    const heldAnswers = Array.from(
      heldAnswersRef.current,
      ([id, heldAnswer]) => [id, heldAnswer.senderId] as const,
    );
    const senderIdsByAnswerId = new Map([...heldAnswers, ...runningAnswersRef.current]);

    return Array.from(senderIdsByAnswerId.keys()).filter(
      (id) => !senderId || senderIdsByAnswerId.get(id) === senderId,
    );
  });

  const endRuns = useStableCallback(
    (runningChannel: Channel, isRunComplete: boolean, senderId?: string) => {
      unnamedEndingsRef.current = unnamedEndingsRef.current.filter(
        (ending) => !!senderId && ending.senderId !== senderId,
      );
      releaseAnswers(runningChannel, getAnswerIds(senderId), isRunComplete);
    },
  );

  const endRunsOnceAllEnded = useStableCallback(
    (runningChannel: Channel, senderId?: string) => {
      const endings = unnamedEndingsRef.current.filter(
        (ending) => !senderId || ending.senderId === senderId,
      );
      const runningIds = getAnswerIds(senderId).filter(
        (id) => runningAnswersRef.current.has(id) && !!getMessage(runningChannel, id),
      );
      if (!endings.length || endings.length < runningIds.length) return;

      const isRunComplete = endings.every((ending) => ending.isRunComplete);
      endRuns(runningChannel, isRunComplete, senderId);
    },
  );

  const handleRunEnded = useStableCallback(
    (runningChannel: Channel, event: AIIndicatorEvent, isRunComplete: boolean) => {
      const eventUserId = event.user?.id;
      const senderId = getAnswerIds(eventUserId).length ? eventUserId : undefined;

      if (event.type === 'ai_indicator.stop') {
        endRuns(runningChannel, isRunComplete, senderId);
        return;
      }

      if (event.type === 'ai_indicator.update' && event.message_id) {
        releaseAnswers(runningChannel, [event.message_id], isRunComplete);
      } else {
        unnamedEndingsRef.current.push({ isRunComplete, senderId });
      }

      if (senderId) endRunsOnceAllEnded(runningChannel, senderId);
      endRunsOnceAllEnded(runningChannel);
    },
  );

  const trackRunningAnswer = useStableCallback(
    (runningChannel: Channel, answerId: string) => {
      const heldAnswer = heldAnswersRef.current.get(answerId);
      if (heldAnswer) heldAnswer.isConfirmed = true;

      const message = getMessage(runningChannel, answerId);
      if (!message?.user || !isMessageAIGenerated?.(message)) return;
      runningAnswersRef.current.set(answerId, message.user.id);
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
        sender,
        senderId: newestMessage.user?.id,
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
          sender,
          senderId: message.user?.id,
        });
      }
      return isHeld;
    },
  );

  useEffect(() => {
    if (!channel) return;

    const heldAnswers = heldAnswersRef.current;
    const runningAnswers = runningAnswersRef.current;

    const handleAIIndicator = (event: AIIndicatorEvent) => {
      const { aiState } = channel.state.getLatestValue();

      if (!isAnswering(aiState)) {
        handleRunEnded(channel, event, aiState === AIStates.Idle);
        return;
      }

      if (event.type === 'ai_indicator.update') {
        trackRunningAnswer(channel, event.message_id);
      }
    };
    const handleConnectionRecovered = () => endRuns(channel, false);
    const handleMessageUpdated = ({ message }: EventPayload<'message.updated'>) => {
      const heldAnswer = message && heldAnswers.get(message.id);
      if (!heldAnswer) return;

      heldAnswer.isConfirmed = true;

      const { aiState } = channel.state.getLatestValue();
      const isRunning = runningAnswers.has(message.id) || isAnswering(aiState);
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
      runningAnswers.clear();
      unnamedEndingsRef.current = [];
    };
  }, [
    activeThreadId,
    channel,
    endRuns,
    handleRunEnded,
    holdRunningAnswer,
    messagePaginator,
    onDrop,
    releaseAnswers,
    trackRunningAnswer,
  ]);

  return holdIfPendingAIAnswer;
};
