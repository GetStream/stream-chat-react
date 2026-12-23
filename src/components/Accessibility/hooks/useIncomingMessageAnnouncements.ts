import { useCallback, useEffect, useRef } from 'react';
import type {
  Channel,
  EventPayload,
  LocalMessage,
  MessagePaginator,
  MessageResponse,
} from 'stream-chat';

import { useHeldAIAnswers } from './useHeldAIAnswers';
import type { MessageAnnouncement } from './useHeldAIAnswers';
import { useAriaLiveAnnouncer } from '../useAriaLiveAnnouncer';
import { useTranslationContext } from '../../../context/TranslationContext';
import type { ChatContextValue } from '../../../context/ChatContext';

const MESSAGE_ANNOUNCEMENT_THROTTLE_MS = 1000;

const isAnnounceableIncomingMessage = (
  message: LocalMessage | MessageResponse,
  ownUserId?: string,
): boolean => {
  const messageUserId = message.user?.id;

  if (!message.id || !messageUserId || messageUserId === ownUserId) {
    return false;
  }

  // `status` only exists on LocalMessage, while a `message.new` event carries a MessageResponse.
  const status = (message as LocalMessage).status;

  return (
    message.type !== 'deleted' &&
    message.type !== 'ephemeral' &&
    message.type !== 'error' &&
    message.type !== 'system' &&
    status !== 'failed' &&
    status !== 'sending'
  );
};

const getSenderName = (
  message: LocalMessage | MessageResponse,
  t: ReturnType<typeof useTranslationContext>['t'],
) =>
  message.user?.name?.trim() ||
  message.user?.id ||
  t('common.anonymous.label', 'Anonymous');

export type UseIncomingMessageAnnouncementsParams = {
  activeThreadId?: string;
  channel?: Channel;
  /**
   * Tells whether a message is AI-generated. An AI-generated message that arrives empty is not
   * announced when it is created. Once it has content, "Answer from … is ready" is announced when
   * the AI indicator is cleared or goes idle. An answer that was stopped, failed, or got its content
   * while no AI indicator ran is announced as a new message, as it may be incomplete. One that stays
   * empty or is deleted is not announced. A clear does not say which answer it ends, so answers that
   * run at the same time are announced once each of them has ended. `MessageList` and
   * `VirtualizedMessageList` pass the one given to `Chat`.
   */
  isMessageAIGenerated?: ChatContextValue['isMessageAIGenerated'];
  /**
   * The list's message paginator (`useMessagePaginator()`). When given, and an AI indicator runs
   * when the list mounts or switches channel or thread, the list holds the newest message its
   * paginator has loaded if that message is AI-generated, and announces it when the answer ends
   * only if a `message.updated` or an AI indicator event for it arrived first, as it may not be the
   * running answer. A reply
   * list that loads after it mounts, as a thread opened for the first time does, holds nothing.
   */
  messagePaginator?: MessagePaginator;
  ownUserId?: string;
  threadList?: boolean;
};

export const useIncomingMessageAnnouncements = ({
  activeThreadId,
  channel,
  isMessageAIGenerated,
  messagePaginator,
  ownUserId,
  threadList = false,
}: UseIncomingMessageAnnouncementsParams) => {
  const announce = useAriaLiveAnnouncer();
  const { t } = useTranslationContext();
  const lastAnnouncementTimestampRef = useRef(0);
  const flushTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const announcedMessageIdsRef = useRef(new Set<string>());
  const pendingAnnouncementsRef = useRef<MessageAnnouncement[]>([]);

  const flushPendingAnnouncements = useCallback(() => {
    const pendingAnnouncements = pendingAnnouncementsRef.current;

    if (!pendingAnnouncements.length) return;

    if (pendingAnnouncements.length === 1) {
      const [{ isAnswerReady, sender: user }] = pendingAnnouncements;

      announce(
        isAnswerReady
          ? t(
              'a11y.incomingMessageAnnouncements.aiAnswerReady.label',
              'Answer from {{user}} is ready',
              { user },
            )
          : t(
              'a11y.incomingMessageAnnouncements.newMessage.label',
              'New message from {{user}}',
              { user },
            ),
      );
    } else {
      announce(
        t('common.newMessages.label', {
          count: pendingAnnouncements.length,
          defaultValue_one: '{{count}} new message',
          defaultValue_other: '{{count}} new messages',
        }),
      );
    }

    pendingAnnouncementsRef.current = [];
    lastAnnouncementTimestampRef.current = Date.now();
  }, [announce, t]);

  const scheduleFlush = useCallback(() => {
    if (flushTimeoutRef.current) return;

    const now = Date.now();
    const elapsedSinceLastAnnouncement = now - lastAnnouncementTimestampRef.current;

    if (elapsedSinceLastAnnouncement >= MESSAGE_ANNOUNCEMENT_THROTTLE_MS) {
      flushPendingAnnouncements();
      return;
    }

    flushTimeoutRef.current = setTimeout(() => {
      flushTimeoutRef.current = undefined;
      flushPendingAnnouncements();
    }, MESSAGE_ANNOUNCEMENT_THROTTLE_MS - elapsedSinceLastAnnouncement);
  }, [flushPendingAnnouncements]);

  const queueAnnouncements = useCallback(
    (announcements: MessageAnnouncement[]) => {
      pendingAnnouncementsRef.current.push(...announcements);
      scheduleFlush();
    },
    [scheduleFlush],
  );

  const getAnnouncementSender = useCallback(
    (message: LocalMessage | MessageResponse) => {
      if (!isAnnounceableIncomingMessage(message, ownUserId)) return;

      const isReply = !!message.parent_id;
      const belongsToActiveThread =
        !!activeThreadId && message.parent_id === activeThreadId;
      const shouldAnnounceInThreadList = threadList && belongsToActiveThread;
      const shouldAnnounceInMainList = !threadList && !isReply;

      if (!shouldAnnounceInThreadList && !shouldAnnounceInMainList) return;

      if (announcedMessageIdsRef.current.has(message.id)) return;

      const sender = getSenderName(message, t);
      return sender;
    },
    [activeThreadId, ownUserId, t, threadList],
  );

  const forgetMessages = useCallback((messageIds: string[]) => {
    messageIds.forEach((messageId) => announcedMessageIdsRef.current.delete(messageId));
  }, []);

  const holdIfPendingAIAnswer = useHeldAIAnswers({
    activeThreadId,
    channel,
    getAnnouncementSender,
    isMessageAIGenerated,
    messagePaginator,
    onDrop: forgetMessages,
    onRelease: queueAnnouncements,
  });

  useEffect(
    () => () => {
      if (flushTimeoutRef.current) {
        clearTimeout(flushTimeoutRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (!channel) {
      return;
    }

    const handleMessageNew = ({ cid, message }: EventPayload<'message.new'>) => {
      if (!message || (cid && cid !== channel.cid)) return;

      const sender = getAnnouncementSender(message);
      if (sender === undefined) return;

      if (announcedMessageIdsRef.current.size > 500) {
        announcedMessageIdsRef.current.clear();
      }
      announcedMessageIdsRef.current.add(message.id);

      if (holdIfPendingAIAnswer(message, sender)) return;

      queueAnnouncements([{ isAnswerReady: false, sender }]);
    };

    const subscription = channel.on('message.new', handleMessageNew);

    return () => {
      subscription.unsubscribe();
      if (flushTimeoutRef.current) {
        clearTimeout(flushTimeoutRef.current);
        flushTimeoutRef.current = undefined;
      }
    };
  }, [channel, getAnnouncementSender, holdIfPendingAIAnswer, queueAnnouncements]);
};
