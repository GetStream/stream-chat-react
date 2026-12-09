import type { ReactEventHandler } from 'react';
import React, { createContext, useCallback, useContext, useMemo } from 'react';
import { useMessageContext } from './MessageContext';
import { requireContext } from './requireContext';
import {
  isMessageBounced,
  useMessageComposerController,
  useRetryHandler,
} from '../components';
import { useMessagePaginator } from '../hooks/useMessagePaginator';
import { savePreEditSnapshot } from '../components/MessageComposer/preEditSnapshot';
import type { LocalMessage } from 'stream-chat';
import type { PropsWithChildrenOnly } from '../types/types';

export interface MessageBounceContextValue {
  handleDelete: ReactEventHandler;
  handleEdit: ReactEventHandler;
  handleRetry: ReactEventHandler;
  message: LocalMessage;
}

const MessageBounceContext = createContext<MessageBounceContextValue | undefined>(
  undefined,
);

export function useMessageBounceContext() {
  return requireContext(
    useContext(MessageBounceContext),
    'useMessageBounceContext',
    'MessageBounceProvider',
  );
}

export function MessageBounceProvider({ children }: PropsWithChildrenOnly) {
  const messageComposer = useMessageComposerController();
  const { message } = useMessageContext();
  const doHandleRetry = useRetryHandler();

  if (!isMessageBounced(message)) {
    console.warn(
      `The MessageBounceProvider was rendered for a message that is not bounced. Have you missed the "isMessageBounced" check?`,
    );
  }

  const messagePaginator = useMessagePaginator();

  const handleDelete: ReactEventHandler = useCallback(() => {
    messagePaginator.removeItem({ id: message.id });
  }, [message, messagePaginator]);

  const handleEdit: ReactEventHandler = useCallback(
    (e) => {
      e.preventDefault();
      savePreEditSnapshot(messageComposer);
      messageComposer.initState({ composition: message });
    },
    [message, messageComposer],
  );

  const handleRetry: ReactEventHandler = useCallback(() => {
    // A failed retry marks the message failed again; that is its report, not the rejection.
    doHandleRetry({ localMessage: message }).catch(() => undefined);
  }, [doHandleRetry, message]);

  const value = useMemo(
    () => ({
      handleDelete,
      handleEdit,
      handleRetry,
      message,
    }),
    [handleDelete, handleEdit, handleRetry, message],
  );

  return (
    <MessageBounceContext.Provider value={value}>
      {children}
    </MessageBounceContext.Provider>
  );
}
