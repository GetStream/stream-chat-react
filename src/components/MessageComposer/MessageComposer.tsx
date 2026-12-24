import type { PropsWithChildren } from 'react';
import React, { useEffect } from 'react';
import type { MessageComposer as MessageComposerController } from 'stream-chat';

import { MessageComposerUI as DefaultMessageComposerUI } from './MessageComposerUI';
import { useMessageComposerController } from './hooks';
import { useCreateMessageComposerContext } from './hooks/useCreateMessageComposerContext';
import { useMessageComposerBindings } from './hooks/useMessageComposerBindings';
import { useComponentContext } from '../../context/ComponentContext';
import { MessageComposerContextProvider } from '../../context/MessageComposerContext';
import {
  DialogManagerProvider,
  useMessageComposerControllerContext,
} from '../../context';
import { useStableId } from '../UtilityComponents/useStableId';

import type { CustomAudioRecordingConfig } from '../MediaRecorder';
import { useRegisterDropHandlers } from './WithDragAndDropUpload';

export type EmojiSearchIndexResult = {
  id: string;
  name: string;
  skins: Array<{ native: string }>;
  emoticons?: Array<string>;
  native?: string;
};

export interface EmojiSearchIndex {
  search: (
    query: string,
  ) => PromiseLike<Array<EmojiSearchIndexResult>> | Array<EmojiSearchIndexResult> | null;
}

export type MessageComposerProps = {
  /**
   * Additional props for the underlying textarea. `defaultValue`, `value`, `style` and `disabled`
   * are excluded because the composer controls them. `className` is added to the textarea's
   * classes, next to a `TextareaComposer` `className`. `onPaste` runs before the composer's paste
   * handling; calling `event.preventDefault()` in it skips that handling. A `TextareaComposer`
   * `onPaste` prop replaces this one.
   * [Available props](https://www.npmjs.com/package/react-textarea-autosize)
   */
  additionalTextareaProps?: Omit<
    React.TextareaHTMLAttributes<HTMLTextAreaElement>,
    'defaultValue' | 'style' | 'disabled' | 'value'
  >;
  /**
   * When enabled, recorded messages are not sent immediately. They stack up with other attachments
   * in the composer, so the user can send several attachments in the same message.
   */
  asyncMessagesMultiSendEnabled?: boolean;
  /**
   * Audio recording parameters for voice messages. A new object with the same values keeps the
   * recorder; changed values replace it, which cancels a recording in progress. Functions in it,
   * such as `transcoderConfig.encoder`, compare by identity, so pass a stable one.
   */
  audioRecordingConfig?: CustomAudioRecordingConfig;
  /** Whether the UI to record voice messages is shown. */
  audioRecordingEnabled?: boolean;
  /** If true, focuses the text input on mount. */
  focus?: boolean;
  /**
   * Names the file of a voice recording from its MIME type. Defaults to
   * `audio_recording_<ISO date>.<extension>`.
   */
  generateRecordingTitle?: (mimeType: string) => string;
  // todo: what sense does hideSendButton prop make, when we have message composer actions (recording, send msg). Can we remove it?
  // /** Allows to hide MessageComposer's send button. */
  hideSendButton?: boolean;
  /** Max number of rows the textarea can grow to. Defaults to 10. */
  maxRows?: number;
  /** Min number of rows of the textarea. While empty, it has a single row unless this is set. */
  minRows?: number;
  /**
   * Decides whether a keydown submits the message. By default `Enter` submits unless an IME
   * composition is active, and `Shift`+`Enter` inserts a new line.
   *
   * ```tsx
   * const defaultShouldSubmit = (event) =>
   *   event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing;
   * ```
   */
  shouldSubmit?: (event: React.KeyboardEvent<HTMLTextAreaElement>) => boolean;
};

/**
 * How many mounted `<MessageComposer/>` components show each composer controller. The unmount
 * cleanup clears a controller only when none does, so one still on screen (e.g. after StrictMode's
 * remount) keeps its composition.
 */
const onScreenCounts = new WeakMap<MessageComposerController, number>();

/** Counts the controller as shown by one more mounted `<MessageComposer/>`; returns the release. */
const markOnScreen = (controller: MessageComposerController) => {
  onScreenCounts.set(controller, (onScreenCounts.get(controller) ?? 0) + 1);
  return () => {
    onScreenCounts.set(controller, (onScreenCounts.get(controller) ?? 1) - 1);
  };
};

/** Whether a mounted `<MessageComposer/>` shows the controller. */
const isOnScreen = (controller: MessageComposerController) =>
  (onScreenCounts.get(controller) ?? 0) > 0;

const composersClearedWithDraft = new WeakSet<MessageComposerController>();

const MessageComposerProvider = (props: PropsWithChildren<MessageComposerProps>) => {
  const messageComposerBindings = useMessageComposerBindings(props);

  const messageComposerContextValue = useCreateMessageComposerContext({
    ...messageComposerBindings,
    ...props,
  });

  const messageComposer = useMessageComposerController();
  const suppliedComposer = useMessageComposerControllerContext();

  useEffect(() => {
    const releaseOnScreen = markOnScreen(messageComposer);
    return () => {
      releaseOnScreen();
      // `createDraft` already skips edits and composers with drafts disabled.
      const draftSaved = messageComposer.createDraft().catch(console.error);
      // Only the thread's or channel's own composer is cleared here. One supplied through
      // `MessageComposerControllerProvider` belongs to its supplier, who decides when to clear
      // it: clearing on unmount would discard an edit the supplier still holds (visible in Strict
      // Mode).
      if (messageComposer === suppliedComposer) return;
      draftSaved.finally(() => {
        if (isOnScreen(messageComposer) || messageComposer.editedScheduledMessage) return;
        if (messageComposer.draftId) composersClearedWithDraft.add(messageComposer);
        messageComposer.clear();
      });
    };
  }, [messageComposer, suppliedComposer]);

  useEffect(() => {
    const { threadId } = messageComposer;
    const wasClearedWithDraft = composersClearedWithDraft.delete(messageComposer);
    if (
      !(threadId || wasClearedWithDraft) ||
      !messageComposer.channel ||
      !messageComposer.contentIsEmpty ||
      !messageComposer.config.drafts.enabled
    )
      return;
    // Restores the draft into a composer that is still empty.
    messageComposer.channel
      .getDraft({ parent_id: threadId ?? undefined })
      .then(({ draft }) => {
        const { compositionIsEmpty, editedMessage, editedScheduledMessage } =
          messageComposer;
        if (!draft || !compositionIsEmpty || editedMessage || editedScheduledMessage)
          return;
        messageComposer.initState({ composition: draft });
      })
      .catch(console.error);
  }, [messageComposer]);

  useRegisterDropHandlers();

  return (
    <MessageComposerContextProvider value={messageComposerContextValue}>
      {props.children}
    </MessageComposerContextProvider>
  );
};

const UnMemoizedMessageComposer = (props: MessageComposerProps) => {
  const { MessageComposerUI = DefaultMessageComposerUI } = useComponentContext();
  const messageComposer = useMessageComposerController();
  const id = useStableId();

  const dialogManagerId = messageComposer.threadId
    ? `message-input-dialog-manager-thread-${id}`
    : `message-input-dialog-manager-${id}`;

  return (
    <DialogManagerProvider id={dialogManagerId}>
      <MessageComposerProvider {...props}>
        <MessageComposerUI />
      </MessageComposerProvider>
    </DialogManagerProvider>
  );
};

/**
 * Provides the composer context and dialog manager to the `MessageComposerUI` it renders.
 */
export const MessageComposer = React.memo(
  UnMemoizedMessageComposer,
) as typeof UnMemoizedMessageComposer;
