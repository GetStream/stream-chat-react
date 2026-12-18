/* eslint-disable sort-keys */
import React, { forwardRef, useState } from 'react';

import { GlobalModal } from '../Modal';
import {
  isMessageDeleted,
  isOwnMessageWindowExpired,
  isUserMuted,
  type OwnMessageWindowAction,
} from '../Message/utils';
import { isMessageWindowExpiredError } from '../Message/messageWindowExpiredError';
import { useMessageComposerController } from '../MessageComposer/hooks/useMessageComposerController';
import { savePreEditSnapshot } from '../MessageComposer/preEditSnapshot';
import { useNotificationApi } from '../Notifications';
import { useUserBlock } from '../../hooks/useUserBlock';
import { useMessageReminder } from '../Message/hooks/useMessageReminder';
import { ReactionSelector as DefaultReactionSelector } from '../Reactions';
import { ReactionSelectorWithButton } from '../Reactions/ReactionSelectorWithButton';
import {
  useChannel,
  useChatContext,
  useComponentContext,
  useComponentContextIcons,
  useMessageContext,
  useTranslationContext,
} from '../../context';
import { RemindMeSubmenu, RemindMeSubmenuHeader } from './RemindMeSubmenu';
import { DownloadSubmenu, DownloadSubmenuHeader } from './DownloadSubmenu';
import {
  ContextMenuButton,
  DialogAnchor,
  useContextMenuContext,
  useDialogIsOpen,
  useDialogOnNearestManager,
} from '../Dialog';
import { MessageActions, type MessageActionSetItem } from './MessageActions';
import { QuickMessageActionsButton } from './QuickMessageActionButton';
import clsx from 'clsx';
import type { LocalMessage } from 'stream-chat';
import { DeleteMessageAlert } from './DeleteMessageAlert';
import { downloadAttachment, isDownloadableAttachment } from './downloadUtils';

const msgActionsBoxButtonClassName =
  'str-chat__message-actions-list-item-button' as const;

const MessageActionsMenuItemButton = (
  props: React.ComponentProps<typeof ContextMenuButton>,
) => <ContextMenuButton {...props} />;

const getErrorMessage = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

const getNotificationError = (error: unknown): Error | undefined => {
  if (error instanceof Error) return error;
  if (typeof error === 'string') return new Error(error);
  if (error && typeof error === 'object' && 'message' in error) {
    const message = error.message;
    if (typeof message === 'string') return new Error(message);
  }
  return undefined;
};

/**
 * The notification shown instead of editing or deleting a message once the channel type's edit or
 * delete window (`message_edit_window` / `message_delete_window`) has passed: on click, and when the
 * server rejects the request for that reason (error code 142).
 */
const useNotifyMessageWindowExpired = () => {
  const { addNotification } = useNotificationApi();
  const { t } = useTranslationContext();

  return (message: LocalMessage, action: OwnMessageWindowAction) =>
    addNotification({
      context: { message },
      emitter: 'MessageActions',
      message:
        action === 'edit'
          ? t('message.editWindowExpired.text', 'You can no longer edit this message')
          : t(
              'message.deleteWindowExpired.text',
              'You can no longer delete this message',
            ),
      severity: 'info',
      type: `validation:message:${action}:window-expired`,
    });
};

const COMPOSER_TEXTAREA_SELECTOR = '.str-chat__textarea__textarea';

/**
 * The composer next to the message list the menu was opened from: the thread's for a message in a
 * thread, the channel's otherwise. Several composers can be on screen (a thread panel, channels side
 * by side), so it is looked up from the menu's anchor. Only an anchor outside any channel or thread
 * (a custom layout) falls back to the first composer in the page: inside one, a composer showing no
 * textarea (while recording audio, say) leaves focus where it is rather than moving it elsewhere.
 */
const findComposerTextarea = (
  anchor: HTMLElement | null | undefined,
  message: LocalMessage,
): HTMLTextAreaElement | undefined => {
  const thread = anchor?.closest('.str-chat__thread') ?? null;
  const container = thread ?? anchor?.closest('.str-chat__channel');
  if (container) {
    return Array.from(
      container.querySelectorAll<HTMLTextAreaElement>(COMPOSER_TEXTAREA_SELECTOR),
    ).find((candidate) => candidate.closest('.str-chat__thread') === thread);
  }
  const fallback = document
    .querySelectorAll(
      message.parent_id
        ? `.str-chat__thread ${COMPOSER_TEXTAREA_SELECTOR}`
        : COMPOSER_TEXTAREA_SELECTOR,
    )
    .item(0);
  return fallback instanceof HTMLTextAreaElement ? fallback : undefined;
};

/**
 * Focuses the message's composer (see {@link findComposerTextarea}) on the next frame: by then the
 * menu, which traps focus while open, has started closing and no longer pulls focus back, and the
 * composed text has rendered, so the caret can go after it.
 */
const focusComposerTextarea = (
  anchor: HTMLElement | null | undefined,
  message: LocalMessage,
  { caretAtEnd = false }: { caretAtEnd?: boolean } = {},
) => {
  // Looked up now, while the anchor is still in the document.
  const textarea = findComposerTextarea(anchor, message);
  if (!textarea) return;

  window.requestAnimationFrame(() => {
    textarea.focus();
    if (caretAtEnd)
      textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  });
};

const DefaultMessageActionComponents = {
  dropdown: {
    React() {
      const { IconEmoji } = useComponentContextIcons();
      const { ReactionSelector = DefaultReactionSelector } = useComponentContext();
      const { anchorReferenceElement } = useContextMenuContext();
      const { isMyMessage, message } = useMessageContext();
      const { t } = useTranslationContext();
      const [referenceElement, setReferenceElement] = useState<HTMLElement | null>(null);
      const dialogId = `${DefaultReactionSelector.getDialogId({ messageId: message.id })}-dropdown`;
      const { dialog, dialogManager } = useDialogOnNearestManager({
        id: dialogId,
      });
      const dialogIsOpen = useDialogIsOpen(dialogId, dialogManager?.id);

      return (
        <>
          <DialogAnchor
            dialogManagerId={dialogManager?.id}
            id={dialogId}
            offset={8}
            placement={isMyMessage() ? 'top-end' : 'top-start'}
            referenceElement={referenceElement}
            trapFocus
            updatePositionOnContentResize
          >
            <ReactionSelector dialogId={dialogId} />
          </DialogAnchor>
          <MessageActionsMenuItemButton
            aria-expanded={dialogIsOpen}
            aria-label={t(
              'common.openReactionSelector.ariaLabel',
              'Open Reaction Selector',
            )}
            className={clsx(
              msgActionsBoxButtonClassName,
              'str-chat__message-actions-list-item-button--react',
            )}
            data-testid='dropdown-react-action'
            Icon={IconEmoji}
            onClick={(event) => {
              if (dialogIsOpen) {
                dialog.close();
                return;
              }
              setReferenceElement(
                anchorReferenceElement instanceof HTMLElement
                  ? anchorReferenceElement
                  : event.currentTarget,
              );
              dialog.open();
            }}
          >
            {t('common.addReaction.text', 'Add reaction')}
          </MessageActionsMenuItemButton>
        </>
      );
    },
    ThreadReply() {
      const { IconThread } = useComponentContextIcons();
      const { closeMenu } = useContextMenuContext();
      const { handleOpenThread } = useMessageContext();
      const { t } = useTranslationContext();

      return (
        <MessageActionsMenuItemButton
          aria-label={t('messageActions.openThread.ariaLabel', 'Open Thread')}
          className={msgActionsBoxButtonClassName}
          data-testid='thread-action'
          Icon={IconThread}
          onClick={(e) => {
            handleOpenThread(e);
            closeMenu();
          }}
        >
          {t('messageActions.threadReply.text', 'Thread Reply')}
        </MessageActionsMenuItemButton>
      );
    },
    Quote() {
      const { IconQuote } = useComponentContextIcons();
      const { anchorReferenceElement, closeMenu } = useContextMenuContext();
      const { message } = useMessageContext();
      const { t } = useTranslationContext();
      const messageComposer = useMessageComposerController();

      const handleQuote = () => {
        messageComposer.setQuotedMessage(message);
        focusComposerTextarea(anchorReferenceElement, message);
      };

      return (
        <MessageActionsMenuItemButton
          aria-label={t('messageActions.quoteMessage.ariaLabel', 'Quote Message')}
          className={msgActionsBoxButtonClassName}
          Icon={IconQuote}
          onClick={() => {
            handleQuote();
            closeMenu();
          }}
        >
          {t('messageActions.quoteReply.text', 'Quote Reply')}
        </MessageActionsMenuItemButton>
      );
    },
    Download() {
      const { IconDownload } = useComponentContextIcons();
      const { closeMenu, openSubmenu } = useContextMenuContext();
      const { message } = useMessageContext();
      const { t } = useTranslationContext();

      const downloadableAttachments = (message.attachments ?? []).filter(
        isDownloadableAttachment,
      );

      if (!downloadableAttachments.length) return null;

      return (
        <MessageActionsMenuItemButton
          aria-label={t('common.downloadAttachment.ariaLabel', 'Download attachment')}
          className={msgActionsBoxButtonClassName}
          hasSubMenu={downloadableAttachments.length > 1}
          Icon={IconDownload}
          onClick={(event) => {
            if (downloadableAttachments.length > 1) {
              openSubmenu({
                focusReturnTarget: event.currentTarget,
                Header: DownloadSubmenuHeader,
                Submenu: DownloadSubmenu,
              });
              return;
            }

            void downloadAttachment(downloadableAttachments[0]);
            closeMenu();
          }}
        >
          {t('common.downloadAttachment.title', 'Download Attachment')}
        </MessageActionsMenuItemButton>
      );
    },
    Pin() {
      const { IconPin, IconUnpin } = useComponentContextIcons();
      const { closeMenu } = useContextMenuContext();
      const { handlePin, message } = useMessageContext();
      const { addNotification } = useNotificationApi();
      const { t } = useTranslationContext();
      const isPinned = !!message.pinned;
      return (
        <MessageActionsMenuItemButton
          aria-label={
            isPinned
              ? t('messageActions.unpinMessage.ariaLabel', 'Unpin Message')
              : t('messageActions.pinMessage.ariaLabel', 'Pin Message')
          }
          className={msgActionsBoxButtonClassName}
          Icon={isPinned ? IconUnpin : IconPin}
          onClick={async (event) => {
            closeMenu();
            try {
              await handlePin(event);
              addNotification({
                context: {
                  message,
                },
                emitter: 'MessageActions',
                message: isPinned
                  ? t('messageActions.messageUnpinned.text', 'Message unpinned')
                  : t('common.messagePinned.label', 'Message pinned'),
                severity: 'success',
                type: isPinned ? 'api:message:unpin:success' : 'api:message:pin:success',
              });
            } catch (error) {
              addNotification({
                context: {
                  message,
                },
                emitter: 'MessageActions',
                error: getNotificationError(error),
                message: getErrorMessage(
                  error,
                  isPinned
                    ? t(
                        'common.errorRemovingMessagePin.label',
                        'Error removing message pin',
                      )
                    : t('common.errorPinningMessage.label', 'Error pinning message'),
                ),
                severity: 'error',
                type: isPinned ? 'api:message:unpin:failed' : 'api:message:pin:failed',
              });
            }
          }}
        >
          {isPinned ? t('common.unpin.title', 'Unpin') : t('common.pin.title', 'Pin')}
        </MessageActionsMenuItemButton>
      );
    },
    CopyMessageText() {
      const { IconCopy } = useComponentContextIcons();
      const { closeMenu } = useContextMenuContext();
      const { message } = useMessageContext();
      const { t } = useTranslationContext();

      return (
        <MessageActionsMenuItemButton
          aria-label={t('messageActions.copyMessageText.ariaLabel', 'Copy Message Text')}
          className={msgActionsBoxButtonClassName}
          Icon={IconCopy}
          onClick={() => {
            if (message.text) navigator.clipboard.writeText(message.text);
            closeMenu();
          }}
        >
          {t('messageActions.copyMessage.text', 'Copy Message')}
        </MessageActionsMenuItemButton>
      );
    },
    Resend() {
      const { IconRetry } = useComponentContextIcons();
      const { closeMenu } = useContextMenuContext();
      const { handleRetry, message } = useMessageContext();
      const { t } = useTranslationContext();

      return (
        <MessageActionsMenuItemButton
          aria-label={t('messageActions.resendMessage.ariaLabel', 'Resend Message')}
          className={msgActionsBoxButtonClassName}
          Icon={IconRetry}
          onClick={() => {
            handleRetry(message);
            closeMenu();
          }}
        >
          {t('messageActions.resend.text', 'Resend')}
        </MessageActionsMenuItemButton>
      );
    },
    Edit() {
      const { IconEdit } = useComponentContextIcons();
      const channel = useChannel();
      const messageComposer = useMessageComposerController();
      const { message } = useMessageContext();
      const { t } = useTranslationContext();
      const { anchorReferenceElement, closeMenu } = useContextMenuContext();
      const notifyMessageWindowExpired = useNotifyMessageWindowExpired();

      return (
        <MessageActionsMenuItemButton
          aria-label={t('messageActions.editMessage.ariaLabel', 'Edit Message')}
          className={msgActionsBoxButtonClassName}
          Icon={IconEdit}
          onClick={() => {
            if (isOwnMessageWindowExpired(channel, message, 'edit')) {
              closeMenu();
              notifyMessageWindowExpired(message, 'edit');
              return;
            }
            savePreEditSnapshot(messageComposer);
            messageComposer.initState({ composition: message });
            focusComposerTextarea(anchorReferenceElement, message, { caretAtEnd: true });
            closeMenu();
          }}
        >
          {t('common.editMessage.text', 'Edit Message')}
        </MessageActionsMenuItemButton>
      );
    },
    MarkUnread() {
      const { IconNotification } = useComponentContextIcons();
      const { closeMenu } = useContextMenuContext();
      const { handleMarkUnread, message } = useMessageContext();
      const { addNotification } = useNotificationApi();
      const { t } = useTranslationContext();

      return (
        <MessageActionsMenuItemButton
          aria-label={t(
            'messageActions.markMessageUnread.ariaLabel',
            'Mark Message Unread',
          )}
          className={msgActionsBoxButtonClassName}
          Icon={IconNotification}
          onClick={async (event) => {
            closeMenu();
            try {
              await handleMarkUnread(event);
              addNotification({
                context: {
                  message,
                },
                emitter: 'MessageActions',
                message: t(
                  'messageActions.messageMarkedUnread.text',
                  'Message marked as unread',
                ),
                severity: 'success',
                type: 'api:message:markUnread:success',
              });
            } catch (error) {
              addNotification({
                context: {
                  message,
                },
                emitter: 'MessageActions',
                error: getNotificationError(error),
                message: getErrorMessage(
                  error,
                  t(
                    'messageActions.errorMarkingMessageUnread.text',
                    'Error marking message unread. Cannot mark unread messages older than the newest 100 channel messages.',
                  ),
                ),
                severity: 'error',
                type: 'api:message:markUnread:failed',
              });
            }
          }}
        >
          {t('messageActions.markUnread.text', 'Mark as unread')}
        </MessageActionsMenuItemButton>
      );
    },
    RemindMe() {
      const { IconBell, IconBellOff } = useComponentContextIcons();
      const { closeMenu, openSubmenu } = useContextMenuContext();
      const { client } = useChatContext();
      const { addNotification } = useNotificationApi();
      const { t } = useTranslationContext();
      const { message } = useMessageContext();
      const reminder = useMessageReminder(message.id);
      const messageAlreadyBookmarked = reminder != null && reminder.remindAt == null;

      if (messageAlreadyBookmarked) return null;

      return (
        <MessageActionsMenuItemButton
          aria-label={
            reminder
              ? t('messageActions.removeReminder.ariaLabel', 'Remove Reminder')
              : t('messageActions.remindMeMessage.ariaLabel', 'Remind Me Message')
          }
          className={msgActionsBoxButtonClassName}
          hasSubMenu={!reminder}
          Icon={reminder ? IconBellOff : IconBell}
          onClick={async (event) => {
            if (reminder) {
              closeMenu();
              try {
                await client.reminders.deleteReminder(reminder.id);
                addNotification({
                  context: {
                    message,
                  },
                  emitter: 'MessageActions',
                  message: t('messageActions.removeReminder.text', 'Remove reminder'),
                  severity: 'success',
                  type: 'api:message:reminder:delete:success',
                });
              } catch (error) {
                addNotification({
                  context: {
                    message,
                  },
                  emitter: 'MessageActions',
                  error: getNotificationError(error),
                  message: getErrorMessage(
                    error,
                    t(
                      'messageActions.errorRemovingReminder.text',
                      'Error removing reminder',
                    ),
                  ),
                  severity: 'error',
                  type: 'api:message:reminder:delete:failed',
                });
              }
            } else {
              openSubmenu({
                focusReturnTarget: event.currentTarget,
                Header: RemindMeSubmenuHeader,
                Submenu: RemindMeSubmenu,
              });
            }
          }}
        >
          {reminder
            ? t('messageActions.removeReminder.text', 'Remove reminder')
            : t('messageActions.remindMe.text', 'Remind me')}
        </MessageActionsMenuItemButton>
      );
    },
    SaveForLater() {
      const { IconBookmark, IconBookmarkRemove } = useComponentContextIcons();
      const { closeMenu } = useContextMenuContext();
      const { client } = useChatContext();
      const { addNotification } = useNotificationApi();
      const { message } = useMessageContext();
      const { t } = useTranslationContext();
      const reminder = useMessageReminder(message.id);
      const messageAlreadyHasReminderScheduled = reminder?.remindAt != null;

      if (messageAlreadyHasReminderScheduled) return null;

      return (
        <MessageActionsMenuItemButton
          aria-label={
            reminder
              ? t('messageActions.removeSaveLater.ariaLabel', 'Remove Save For Later')
              : t('messageActions.bookmarkMessage.ariaLabel', 'Bookmark Message')
          }
          className={msgActionsBoxButtonClassName}
          Icon={reminder ? IconBookmarkRemove : IconBookmark}
          onClick={async () => {
            closeMenu();
            try {
              if (reminder) {
                await client.reminders.deleteReminder(reminder.id);
                addNotification({
                  context: {
                    message,
                  },
                  emitter: 'MessageActions',
                  message: t(
                    'messageActions.removeSaveLater.text',
                    'Remove save for later',
                  ),
                  severity: 'success',
                  type: 'api:message:saveForLater:delete:success',
                });
              } else {
                await client.reminders.createReminder({ message_id: message.id });
                addNotification({
                  context: {
                    message,
                  },
                  emitter: 'MessageActions',
                  message: t('common.savedLater.text', 'Saved for later'),
                  severity: 'success',
                  type: 'api:message:saveForLater:create:success',
                });
              }
            } catch (error) {
              addNotification({
                context: {
                  message,
                },
                emitter: 'MessageActions',
                error: getNotificationError(error),
                message: getErrorMessage(
                  error,
                  reminder
                    ? t(
                        'messageActions.errorRemovingSaveLater.text',
                        'Error removing message from saved for later',
                      )
                    : t(
                        'messageActions.errorSavingLater.text',
                        'Error saving message for later',
                      ),
                ),
                severity: 'error',
                type: reminder
                  ? 'api:message:saveForLater:delete:failed'
                  : 'api:message:saveForLater:create:failed',
              });
            }
          }}
        >
          {reminder
            ? t('messageActions.removeSaveLater.text', 'Remove save for later')
            : t('messageActions.saveLater.text', 'Save for later')}
        </MessageActionsMenuItemButton>
      );
    },
    Flag() {
      const { IconFlag } = useComponentContextIcons();
      const { closeMenu } = useContextMenuContext();
      const { handleFlag, message } = useMessageContext();
      const { addNotification } = useNotificationApi();
      const { t } = useTranslationContext();

      return (
        <MessageActionsMenuItemButton
          aria-label={t('messageActions.flagMessage.ariaLabel', 'Flag Message')}
          className={msgActionsBoxButtonClassName}
          Icon={IconFlag}
          onClick={async (event) => {
            closeMenu();
            try {
              await handleFlag(event);
              addNotification({
                context: {
                  message,
                },
                emitter: 'MessageActions',
                message: t(
                  'messageActions.messageSuccessfullyFlagged.text',
                  'Message has been successfully flagged',
                ),
                severity: 'success',
                type: 'api:message:flag:success',
              });
            } catch (error) {
              addNotification({
                context: {
                  message,
                },
                emitter: 'MessageActions',
                error: getNotificationError(error),
                message: getErrorMessage(
                  error,
                  t('messageActions.errorAddingFlag.text', 'Error adding flag'),
                ),
                severity: 'error',
                type: 'api:message:flag:failed',
              });
            }
          }}
        >
          {t('messageActions.flag.text', 'Flag')}
        </MessageActionsMenuItemButton>
      );
    },
    Mute() {
      const { IconAudio, IconMute } = useComponentContextIcons();
      const { closeMenu } = useContextMenuContext();
      const { handleMute, message } = useMessageContext();
      const { addNotification } = useNotificationApi();
      const { mutes } = useChatContext();
      const { t } = useTranslationContext();

      const isMuted = isUserMuted(message, mutes);
      return (
        <MessageActionsMenuItemButton
          aria-label={
            isMuted
              ? t('messageActions.unmuteUser.ariaLabel', 'Unmute User')
              : t('messageActions.muteUser.ariaLabel', 'Mute User')
          }
          className={msgActionsBoxButtonClassName}
          Icon={isMuted ? IconAudio : IconMute}
          onClick={async (event) => {
            closeMenu();
            try {
              await handleMute(event);
              addNotification({
                context: {
                  message,
                },
                emitter: 'MessageActions',
                message: isMuted
                  ? t('common.unmuted.label', '{{ user }} has been unmuted', {
                      user: message.user?.name || message.user?.id,
                    })
                  : t('common.muted.label', '{{ user }} has been muted', {
                      user: message.user?.name || message.user?.id,
                    }),
                severity: 'success',
                type: isMuted ? 'api:user:unmute:success' : 'api:user:mute:success',
              });
            } catch (error) {
              addNotification({
                context: {
                  message,
                },
                emitter: 'MessageActions',
                error: getNotificationError(error),
                message: getErrorMessage(
                  error,
                  isMuted
                    ? t('common.errorUnmutingUser.label', 'Error unmuting a user ...')
                    : t('common.errorMutingUser.label', 'Error muting a user ...'),
                ),
                severity: 'error',
                type: isMuted ? 'api:user:unmute:failed' : 'api:user:mute:failed',
              });
            }
          }}
        >
          {isMuted ? t('common.unmute.title', 'Unmute') : t('common.mute.title', 'Mute')}
        </MessageActionsMenuItemButton>
      );
    },
    Delete() {
      const { IconDelete } = useComponentContextIcons();
      const channel = useChannel();
      const { closeMenu } = useContextMenuContext();
      const { addNotification } = useNotificationApi();
      const { Modal = GlobalModal } = useComponentContext();
      const { handleDelete, message } = useMessageContext();
      const { t } = useTranslationContext();
      const notifyMessageWindowExpired = useNotifyMessageWindowExpired();
      const [openModal, setOpenModal] = useState(false);

      if (isMessageDeleted(message)) return null;

      return (
        <>
          <MessageActionsMenuItemButton
            aria-label={t('messageActions.deleteMessage.ariaLabel', 'Delete Message')}
            className={msgActionsBoxButtonClassName}
            Icon={IconDelete}
            onClick={() => {
              if (isOwnMessageWindowExpired(channel, message, 'delete')) {
                closeMenu();
                notifyMessageWindowExpired(message, 'delete');
                return;
              }
              setOpenModal(true);
            }}
            variant='destructive'
          >
            {t('messageActions.deleteMessageAlert.deleteMessage.title', 'Delete message')}
          </MessageActionsMenuItemButton>
          <Modal open={openModal} role='alertdialog'>
            <DeleteMessageAlert
              onCancel={() => {
                setOpenModal(false);
                closeMenu();
              }}
              onDelete={async () => {
                try {
                  await handleDelete();
                  addNotification({
                    context: {
                      message,
                    },
                    emitter: 'MessageActions',
                    message: t('common.messageDeleted.text', 'Message deleted'),
                    severity: 'success',
                    type: 'api:message:delete:success',
                  });
                } catch (error) {
                  // The window passed between the click check and the server, which keeps the
                  // message: the device clock differs, or the channel type's window changed.
                  if (isMessageWindowExpiredError(error)) {
                    notifyMessageWindowExpired(message, 'delete');
                    return;
                  }
                  addNotification({
                    context: {
                      message,
                    },
                    emitter: 'MessageActions',
                    error: getNotificationError(error),
                    message: getErrorMessage(
                      error,
                      t('common.errorDeletingMessage.label', 'Error deleting message'),
                    ),
                    severity: 'error',
                    type: 'api:message:delete:failed',
                  });
                } finally {
                  setOpenModal(false);
                  closeMenu();
                }
              }}
            />
          </Modal>
        </>
      );
    },
    BlockUser() {
      const { IconNoSign, IconUserCheck } = useComponentContextIcons();
      const { closeMenu } = useContextMenuContext();
      const { message } = useMessageContext();
      const { t } = useTranslationContext();
      const { isBlocked, toggleBlock } = useUserBlock({
        context: { message },
        emitter: 'MessageActions',
        userId: message.user?.id,
      });

      return (
        <MessageActionsMenuItemButton
          aria-label={
            isBlocked
              ? t('common.unblock.ariaLabel', 'Unblock')
              : t('messageActions.blockUser.ariaLabel', 'Block User')
          }
          className={msgActionsBoxButtonClassName}
          Icon={isBlocked ? IconUserCheck : IconNoSign}
          onClick={() => {
            closeMenu();
            requestAnimationFrame(() => void toggleBlock());
          }}
        >
          {isBlocked
            ? t('common.unblock.ariaLabel', 'Unblock')
            : t('common.blockUser.title', 'Block User')}
        </MessageActionsMenuItemButton>
      );
    },
  },
  quick: {
    // eslint-disable-next-line react/display-name
    DropdownToggle: forwardRef<HTMLButtonElement>((_, ref) => {
      const { IconMore } = useComponentContextIcons();
      const { t } = useTranslationContext();
      const { message } = useMessageContext();
      const dropdownDialogIsOpen = useDialogIsOpen(
        MessageActions.getDialogId({ messageId: message.id }),
      );
      const { dialog } = useDialogOnNearestManager({
        id: MessageActions.getDialogId({ messageId: message.id }),
      });
      const reactionSelectorDialogId = DefaultReactionSelector.getDialogId({
        messageId: message.id,
      });
      const { dialog: dropdownReactionSelectorDialog } = useDialogOnNearestManager({
        id: `${reactionSelectorDialogId}-dropdown`,
      });

      return (
        <QuickMessageActionsButton
          aria-expanded={dropdownDialogIsOpen}
          aria-haspopup='true'
          aria-label={t(
            'messageActions.openMessageActionsMenu.ariaLabel',
            'Open Message Actions Menu',
          )}
          className='str-chat__message-actions-box-button'
          data-testid='message-actions-toggle-button'
          onClick={() => {
            // Close dropdown-anchored reaction selectors before toggling actions menu
            // to avoid stale selector re-anchoring.
            dropdownReactionSelectorDialog?.close();
            dialog?.toggle();
          }}
          ref={ref}
        >
          <IconMore className='str-chat__message-action-icon' />
        </QuickMessageActionsButton>
      );
    }),
    React() {
      // No `ReactionIcon` prop: the component resolves the `IconEmoji` slot itself.
      return <ReactionSelectorWithButton />;
    },
    Reply() {
      const { IconReply } = useComponentContextIcons();
      const { handleOpenThread } = useMessageContext();
      const { t } = useTranslationContext();

      return (
        <QuickMessageActionsButton
          aria-label={t('messageActions.openThread.ariaLabel', 'Open Thread')}
          className='str-chat__message-reply-in-thread-button'
          data-testid='thread-action'
          onClick={handleOpenThread}
        >
          <IconReply className='str-chat__message-action-icon' />
        </QuickMessageActionsButton>
      );
    },
  },
};

/**
 * The actions `MessageActions` renders by default. Each item's `isVisible` holds the action's own
 * rule about the message; replace an item to change it. Capabilities, server-side features and the
 * message's status are checked by `useBaseMessageActionSetFilter` and cannot be overridden.
 */
export const defaultMessageActionSet: MessageActionSetItem[] = [
  {
    Component: DefaultMessageActionComponents.quick.DropdownToggle,
    placement: 'quick-dropdown-toggle',
  },
  {
    Component: DefaultMessageActionComponents.quick.Reply,
    placement: 'quick',
    type: 'reply',
  },
  {
    Component: DefaultMessageActionComponents.quick.React,
    placement: 'quick',
    type: 'react',
  },
  {
    Component: DefaultMessageActionComponents.dropdown.React,
    placement: 'dropdown',
    type: 'react',
  },
  {
    Component: DefaultMessageActionComponents.dropdown.ThreadReply,
    placement: 'dropdown',
    type: 'reply',
  },
  {
    Component: DefaultMessageActionComponents.dropdown.Quote,
    placement: 'dropdown',
    type: 'quote',
  },
  {
    Component: DefaultMessageActionComponents.dropdown.Download,
    isVisible: ({ message }) => !!message.attachments?.some(isDownloadableAttachment),
    placement: 'dropdown',
    type: 'download',
  },
  {
    Component: DefaultMessageActionComponents.dropdown.Pin,
    placement: 'dropdown',
    type: 'pin',
  },
  {
    Component: DefaultMessageActionComponents.dropdown.CopyMessageText,
    isVisible: ({ message }) => !!message.text,
    placement: 'dropdown',
    type: 'copyMessageText',
  },
  {
    Component: DefaultMessageActionComponents.dropdown.Resend,
    placement: 'dropdown',
    type: 'resendMessage',
  },
  {
    Component: DefaultMessageActionComponents.dropdown.Edit,
    // A poll message and a giphy have no content the composer can edit.
    isVisible: ({ message }) => !message.poll_id && message.command !== 'giphy',
    placement: 'dropdown',
    type: 'edit',
  },
  {
    Component: DefaultMessageActionComponents.dropdown.MarkUnread,
    placement: 'dropdown',
    type: 'markUnread',
  },
  {
    Component: DefaultMessageActionComponents.dropdown.RemindMe,
    placement: 'dropdown',
    type: 'remindMe',
  },
  {
    Component: DefaultMessageActionComponents.dropdown.SaveForLater,
    placement: 'dropdown',
    type: 'saveForLater',
  },
  {
    Component: DefaultMessageActionComponents.dropdown.Flag,
    placement: 'dropdown',
    type: 'flag',
  },
  {
    Component: DefaultMessageActionComponents.dropdown.Mute,
    placement: 'dropdown',
    type: 'mute',
  },
  {
    Component: DefaultMessageActionComponents.dropdown.Delete,
    placement: 'dropdown',
    type: 'delete',
  },
  {
    Component: DefaultMessageActionComponents.dropdown.BlockUser,
    placement: 'dropdown',
    type: 'blockUser',
  },
] as const;
