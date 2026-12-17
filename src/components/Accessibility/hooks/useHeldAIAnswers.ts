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

const RUNNING_AI_STATES: AIState[] = [
  AIStates.ExternalSources,
  AIStates.Generating,
  AIStates.Thinking,
];

export type MessageAnnouncement = {
  isAnswerReady: boolean;
  sender: string;
};

type HeldAnswer = {
  isConfirmed: boolean;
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

const hasMessageContent = (message: MessageResponse) =>
  !!message.text ||
  !!message.attachments?.length ||
  !!message.poll_id ||
  !!message.shared_location;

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

  const releaseHeldAnswers = useStableCallback((isAnswerReady: boolean) => {
    const heldAnswers = heldAnswersRef.current;

    const announcements = Array.from(heldAnswers.values())
      .filter(({ isConfirmed }) => isConfirmed)
      .map(({ sender }) => ({ isAnswerReady, sender }));
    heldAnswers.clear();

    if (announcements.length) onRelease(announcements);
  });

  const releaseFilledAnswer = useStableCallback((message: MessageResponse) => {
    const heldAnswer = heldAnswersRef.current.get(message.id);

    if (!heldAnswer || !hasMessageContent(message)) return;

    heldAnswersRef.current.delete(message.id);
    onRelease([{ isAnswerReady: false, sender: heldAnswer.sender }]);
  });

  const holdRunningAnswer = useStableCallback(
    (runningChannel: Channel, listPaginator: MessagePaginator) => {
      const { aiState } = runningChannel.state.getLatestValue();
      const newestMessage = listPaginator.items?.at(-1);

      if (
        !newestMessage ||
        !RUNNING_AI_STATES.includes(aiState) ||
        !isMessageAIGenerated?.(newestMessage)
      ) {
        return;
      }

      const sender = getAnnouncementSender(newestMessage);
      if (sender === undefined) return;

      heldAnswersRef.current.set(newestMessage.id, { isConfirmed: false, sender });
    },
  );

  const holdIfPendingAIAnswer = useStableCallback(
    (message: MessageResponse, sender: string) => {
      const isHeld =
        !hasMessageContent(message) && !!isMessageAIGenerated?.(formatMessage(message));
      if (isHeld) heldAnswersRef.current.set(message.id, { isConfirmed: true, sender });
      return isHeld;
    },
  );

  useEffect(() => {
    if (!channel) return;

    const heldAnswers = heldAnswersRef.current;

    const handleAnswerEnd = () => releaseHeldAnswers(true);
    const handleAnswerInterrupted = () => releaseHeldAnswers(false);
    const handleAIStateUpdate = (event: EventPayload<'ai_indicator.update'>) => {
      if (event.ai_state === AIStates.Error) handleAnswerInterrupted();
    };
    const handleMessageDeleted = ({ message }: EventPayload<'message.deleted'>) => {
      if (message) heldAnswers.delete(message.id);
    };
    const handleMessageUpdated = ({ message }: EventPayload<'message.updated'>) => {
      if (!message) return;

      const heldAnswer = heldAnswers.get(message.id);
      if (heldAnswer) heldAnswer.isConfirmed = true;

      const { aiState } = channel.state.getLatestValue();
      if (!RUNNING_AI_STATES.includes(aiState)) releaseFilledAnswer(message);
    };

    const subscriptions = [
      channel.getClient().on('connection.recovered', handleAnswerInterrupted),
      channel.on('ai_indicator.clear', handleAnswerEnd),
      channel.on('ai_indicator.stop', handleAnswerEnd),
      channel.on('ai_indicator.update', handleAIStateUpdate),
      channel.on('message.deleted', handleMessageDeleted),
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
    holdRunningAnswer,
    messagePaginator,
    onDrop,
    releaseFilledAnswer,
    releaseHeldAnswers,
  ]);

  return holdIfPendingAIAnswer;
};
