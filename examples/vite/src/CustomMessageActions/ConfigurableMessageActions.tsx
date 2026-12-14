import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { DeleteMessageOptions, LocalMessage } from 'stream-chat';
import {
  Alert,
  asDynamicKey,
  Button,
  ContextMenuButton,
  defaultMessageActionSet,
  GlobalModal,
  IconDelete,
  IconEyeFill,
  IconNotification,
  MessageActions,
  type MessageActionSetItem,
  type MessageActionVisibilityFilterParams,
  modalDialogManagerId,
  SwitchField,
  useComponentContext,
  useContextMenuContext,
  useDialog,
  useDialogIsOpen,
  useMessageContext,
  useModalContext,
  useNotificationApi,
  useThreadContext,
  useTranslationContext,
} from 'stream-chat-react';

import { useAppSettingsSelector } from '../AppSettings';
import type { MessageActionSurface } from '../AppSettings';
import { InlineEditMessageAction } from '../InlineEditMessage';
import {
  MessageInfoPromptDialog,
  messageInfoPromptDialogId,
} from '../AppSettings/ActionsMenu/MessageInfoPromptDialog';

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

type CustomDeleteMessageAlertProps = {
  enableOptionConfiguration: boolean;
  onCancel: () => void;
  onDelete: (options: DeleteMessageOptions) => Promise<void>;
};

const CustomDeleteMessageAlert = ({
  enableOptionConfiguration,
  onCancel,
  onDelete,
}: CustomDeleteMessageAlertProps) => {
  const { t } = useTranslationContext();
  const { close } = useModalContext();
  const [deleteForMe, setDeleteForMe] = useState(false);
  const [hardDelete, setHardDelete] = useState(false);
  const [softDelete, setSoftDelete] = useState(true);

  return (
    <Alert.Root
      className='str-chat__delete-message-alert'
      data-testid='message-delete-alert'
    >
      <Alert.Header
        description={t(
          'messageActions.deleteMessageAlert.description',
          'Are you sure you want to delete this message?',
        )}
        title={t(
          'messageActions.deleteMessageAlert.deleteMessage.title',
          'Delete message',
        )}
      />
      {enableOptionConfiguration && (
        <div className='app__custom-delete-message-alert__options'>
          <SwitchField
            checked={deleteForMe}
            id='delete-message-alert-delete-only-for-me-switch'
            onChange={(event) => setDeleteForMe(event.target.checked)}
          >
            {t(
              asDynamicKey('viteExample.deleteAlert.deleteForMeOnly.label'),
              'Delete for me only',
            )}
          </SwitchField>
          <SwitchField
            checked={hardDelete}
            id='delete-message-alert-hard-delete-switch'
            onChange={(event) => {
              const checked = event.target.checked;

              setHardDelete(checked);
              if (checked) setSoftDelete(false);
              if (!checked && !softDelete) setSoftDelete(true);
            }}
          >
            {t(asDynamicKey('viteExample.deleteAlert.hardDelete.label'), 'Hard delete')}
          </SwitchField>
          <SwitchField
            checked={softDelete}
            id='delete-message-alert-soft-delete-switch'
            onChange={(event) => {
              const checked = event.target.checked;

              setSoftDelete(checked);
              if (checked) setHardDelete(false);
              if (!checked && !hardDelete) setHardDelete(true);
            }}
          >
            {t(asDynamicKey('viteExample.deleteAlert.softDelete.label'), 'Soft delete')}
          </SwitchField>
        </div>
      )}
      <Alert.Actions>
        <Button
          appearance='outline'
          className='str-chat__delete-message-alert__delete-button'
          data-testid='delete-message-alert-delete-button'
          onClick={() => onDelete({ delete_for_me: deleteForMe, hard: hardDelete })}
          size='md'
          variant='danger'
        >
          {t('messageActions.deleteMessageAlert.deleteMessage.title', 'Delete message')}
        </Button>
        <Button
          appearance='outline'
          className='str-chat__delete-message-alert__cancel-button'
          data-testid='delete-message-alert-cancel-button'
          onClick={() => {
            onCancel();
            close();
          }}
          size='md'
          variant='secondary'
        >
          {t('common.cancel.label', 'Cancel')}
        </Button>
      </Alert.Actions>
    </Alert.Root>
  );
};

type OpenDeleteDialogParams = {
  handleDelete: (options?: DeleteMessageOptions) => Promise<void> | void;
  message: LocalMessage;
};

type CustomDeleteActionContextValue = {
  openDeleteDialog: (params: OpenDeleteDialogParams) => void;
  openMessageInfoDialog: (params: OpenMessageInfoDialogParams) => void;
};

const CustomDeleteActionContext = createContext<
  CustomDeleteActionContextValue | undefined
>(undefined);

const useCustomDeleteActionContext = () => {
  const contextValue = useContext(CustomDeleteActionContext);

  if (!contextValue) {
    throw new Error(
      'useCustomDeleteActionContext must be used within CustomDeleteActionContext.Provider',
    );
  }

  return contextValue;
};

const CustomDeleteMessageAction = () => {
  const { closeMenu } = useContextMenuContext();
  const { openDeleteDialog } = useCustomDeleteActionContext();
  const { handleDelete, message } = useMessageContext();
  const { t } = useTranslationContext();

  return (
    <ContextMenuButton
      aria-label={t('messageActions.deleteMessage.ariaLabel', 'Delete Message')}
      className='str-chat__message-actions-list-item-button'
      Icon={IconDelete}
      onClick={() => {
        openDeleteDialog({ handleDelete, message });
        closeMenu();
      }}
      variant='destructive'
    >
      {t('messageActions.deleteMessageAlert.deleteMessage.title', 'Delete message')}
    </ContextMenuButton>
  );
};

const CustomMarkOwnUnreadMessageAction = () => {
  const { closeMenu } = useContextMenuContext();
  const { handleMarkUnread, isMyMessage, message } = useMessageContext();
  const { addNotification } = useNotificationApi();
  const { t } = useTranslationContext();

  if (!isMyMessage()) return null;

  return (
    <ContextMenuButton
      aria-label={t('messageActions.markMessageUnread.ariaLabel', 'Mark Message Unread')}
      className='str-chat__message-actions-list-item-button'
      Icon={IconNotification}
      onClick={async (event) => {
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
        } finally {
          closeMenu();
        }
      }}
    >
      {t('messageActions.markUnread.text', 'Mark as unread')}
    </ContextMenuButton>
  );
};

type OpenMessageInfoDialogParams = {
  message: LocalMessage;
  referenceElement: HTMLElement | null;
};

const CustomViewMessageInfoAction = () => {
  const { anchorReferenceElement, closeMenu } = useContextMenuContext();
  const { openMessageInfoDialog } = useCustomDeleteActionContext();
  const { message } = useMessageContext();

  return (
    <ContextMenuButton
      className='str-chat__message-actions-list-item-button'
      Icon={IconEyeFill}
      onClick={(event) => {
        openMessageInfoDialog({
          message,
          referenceElement:
            anchorReferenceElement instanceof HTMLElement
              ? anchorReferenceElement
              : event.currentTarget,
        });
        closeMenu();
      }}
    >
      View message info
    </ContextMenuButton>
  );
};

type SupportedCustomMessageActionType =
  | 'delete'
  | 'editInline'
  | 'markOwnUnread'
  | 'viewMessageInfo';

type CustomMessageActionOverrideSpec = {
  actionSetItem: MessageActionSetItem;
  insertBeforeType?: string;
  enabled: boolean;
  mode: 'append' | 'replace';
};

const applyCustomMessageActionOverrides = ({
  messageActionSet,
  overrides,
}: {
  messageActionSet: MessageActionSetItem[];
  overrides: CustomMessageActionOverrideSpec[];
}) =>
  overrides.reduce((acc, { actionSetItem, enabled, insertBeforeType, mode }) => {
    if (!enabled || actionSetItem.placement === 'quick-dropdown-toggle') return acc;
    const actionType = actionSetItem.type;
    if (mode === 'append') {
      if (!insertBeforeType) return [...acc, actionSetItem];

      const insertBeforeIndex = acc.findIndex(
        (messageActionSetItem) =>
          'type' in messageActionSetItem &&
          messageActionSetItem.type === insertBeforeType,
      );

      if (insertBeforeIndex < 0) return [...acc, actionSetItem];

      return [
        ...acc.slice(0, insertBeforeIndex),
        actionSetItem,
        ...acc.slice(insertBeforeIndex),
      ];
    }

    return [
      ...acc.filter(
        (messageActionSetItem) =>
          !('type' in messageActionSetItem) || messageActionSetItem.type !== actionType,
      ),
      actionSetItem,
    ];
  }, messageActionSet);

export const ConfigurableMessageActions = (
  props: React.ComponentProps<typeof MessageActions>,
) => {
  const { message: currentMessage } = useMessageContext();
  const { addNotification } = useNotificationApi();
  const { Modal = GlobalModal } = useComponentContext();
  const [deleteDialogTarget, setDeleteDialogTarget] =
    useState<OpenDeleteDialogParams | null>(null);
  const [messageInfoDialogTarget, setMessageInfoDialogTarget] =
    useState<OpenMessageInfoDialogParams | null>(null);
  const { t } = useTranslationContext();
  const currentMessageInfoDialogId = `${messageInfoPromptDialogId}-${currentMessage.id}`;
  // Bound to the modal manager rather than the nearest one. `DialogPortalEntry` renders a dialog
  // into its manager's portal destination, and the nearest manager's destination sits inside the
  // channel column -- which the sidebar overlay (`position: relative; z-index: 2`) paints over, so
  // the dialog came up behind it. The modal manager's destination is mounted by `Chat`, above the
  // layout, which is where an app-level dialog belongs anyway.
  const messageInfoDialog = useDialog({
    dialogManagerId: modalDialogManagerId,
    id: currentMessageInfoDialogId,
  });
  const messageInfoDialogIsOpen = useDialogIsOpen(
    currentMessageInfoDialogId,
    modalDialogManagerId,
  );
  // Which list this message is rendered in. Both message lists derive the same flag from the thread
  // context, so asking it directly works whichever one is rendering.
  const surface: MessageActionSurface = useThreadContext() ? 'thread' : 'channel';
  const { customMessageActions } = useAppSettingsSelector(
    (state) => state.messageActions,
  );
  const surfaceActions = customMessageActions[surface];
  const { disabledPreviewSections } = useAppSettingsSelector((state) => state.composer);
  // A composer without the quoted or edited message preview has nowhere to show what these
  // actions put into it, so they go along with the preview (Settings -> Composer).
  const quoteDisabled = disabledPreviewSections.includes('quotedMessage');
  const editDisabled = disabledPreviewSections.includes('editedMessage');
  const pollDisabled = disabledPreviewSections.includes('poll');
  const customDeleteEnabled = surfaceActions.delete.enableOptionConfiguration;
  const configurableActionSet = useMemo(() => {
    const baseActionSet = props.messageActionSet ?? defaultMessageActionSet;
    // While the Poll preview shows, a poll goes out with the message's text and attachments, so
    // the message stays editable. Only the edit item's own rule changes: the SDK still requires
    // the update-message capability.
    const actionSet = pollDisabled
      ? baseActionSet
      : baseActionSet.map((item) =>
          item.placement !== 'quick-dropdown-toggle' && item.type === 'edit'
            ? {
                ...item,
                isVisible: ({ message }: MessageActionVisibilityFilterParams) =>
                  message.command !== 'giphy',
              }
            : item,
        );
    const actionOverrides: Record<
      SupportedCustomMessageActionType,
      Omit<CustomMessageActionOverrideSpec, 'enabled'>
    > = {
      delete: {
        actionSetItem: {
          Component: CustomDeleteMessageAction,
          placement: 'dropdown',
          type: 'delete',
        },
        mode: 'replace',
      },
      // Next to the built-in edit, so the two ways of editing read as alternatives.
      editInline: {
        actionSetItem: {
          Component: InlineEditMessageAction,
          placement: 'dropdown',
          type: 'editInline',
        },
        insertBeforeType: 'edit',
        mode: 'append',
      },
      markOwnUnread: {
        actionSetItem: {
          Component: CustomMarkOwnUnreadMessageAction,
          placement: 'dropdown',
          type: 'markOwnUnread',
        },
        insertBeforeType: 'remindMe',
        mode: 'append',
      },
      viewMessageInfo: {
        actionSetItem: {
          Component: CustomViewMessageInfoAction,
          placement: 'dropdown',
          type: 'viewMessageInfo',
        },
        insertBeforeType: 'remindMe',
        mode: 'append',
      },
    };

    const overrides: CustomMessageActionOverrideSpec[] = [
      {
        ...actionOverrides.delete,
        enabled: customDeleteEnabled,
      },
      {
        ...actionOverrides.editInline,
        enabled: surfaceActions.inlineEdit,
      },
      {
        ...actionOverrides.markOwnUnread,
        enabled: surfaceActions.markOwnUnread,
      },
      {
        ...actionOverrides.viewMessageInfo,
        enabled: surfaceActions.viewMessageInfo,
      },
    ];

    const withOverrides = applyCustomMessageActionOverrides({
      messageActionSet: actionSet,
      overrides,
    });

    const disabledActionTypes = [
      ...surfaceActions.disabledActionTypes,
      ...(quoteDisabled ? ['quote'] : []),
      ...(editDisabled ? ['edit', 'editInline'] : []),
    ];

    // Turning a default action off is just dropping it from the set; the SDK's base filter still
    // has the last word on whatever remains.
    if (!disabledActionTypes.length) return withOverrides;

    return withOverrides.filter(
      (item) => !('type' in item) || !disabledActionTypes.includes(item.type),
    );
  }, [
    customDeleteEnabled,
    editDisabled,
    pollDisabled,
    quoteDisabled,
    surfaceActions.disabledActionTypes,
    surfaceActions.inlineEdit,
    surfaceActions.markOwnUnread,
    surfaceActions.viewMessageInfo,
    props.messageActionSet,
  ]);
  const openDeleteDialog = useCallback((params: OpenDeleteDialogParams) => {
    setDeleteDialogTarget(params);
  }, []);
  const closeMessageInfoDialog = useCallback(() => {
    messageInfoDialog.close();
    setMessageInfoDialogTarget(null);
  }, [messageInfoDialog]);
  const openMessageInfoDialog = useCallback(
    (params: OpenMessageInfoDialogParams) => {
      setMessageInfoDialogTarget(params);
      messageInfoDialog.open();
    },
    [messageInfoDialog],
  );

  useEffect(() => {
    if (!customDeleteEnabled && deleteDialogTarget) {
      setDeleteDialogTarget(null);
    }
  }, [customDeleteEnabled, deleteDialogTarget]);

  useEffect(() => {
    if (surfaceActions.viewMessageInfo) return;
    if (!messageInfoDialogTarget) return;

    closeMessageInfoDialog();
  }, [closeMessageInfoDialog, surfaceActions.viewMessageInfo, messageInfoDialogTarget]);

  return (
    <CustomDeleteActionContext.Provider
      value={{ openDeleteDialog, openMessageInfoDialog }}
    >
      <MessageActions {...props} messageActionSet={configurableActionSet} />
      {messageInfoDialogTarget && (
        <MessageInfoPromptDialog
          dialogId={currentMessageInfoDialogId}
          dialogIsOpen={messageInfoDialogIsOpen}
          dialogManagerId={modalDialogManagerId}
          message={
            surfaceActions.viewMessageInfo ? messageInfoDialogTarget.message : null
          }
          onClose={closeMessageInfoDialog}
          referenceElement={messageInfoDialogTarget.referenceElement}
        />
      )}
      <Modal
        onClose={() => {
          setDeleteDialogTarget(null);
        }}
        open={customDeleteEnabled && Boolean(deleteDialogTarget)}
      >
        {customDeleteEnabled && deleteDialogTarget && (
          <CustomDeleteMessageAlert
            enableOptionConfiguration={surfaceActions.delete.enableOptionConfiguration}
            onCancel={() => {
              setDeleteDialogTarget(null);
            }}
            onDelete={async (options) => {
              try {
                await deleteDialogTarget.handleDelete(options);
                addNotification({
                  context: {
                    message: deleteDialogTarget.message,
                  },
                  emitter: 'MessageActions',
                  message: t('common.messageDeleted.text', 'Message deleted'),
                  severity: 'success',
                  type: 'api:message:delete:success',
                });
              } catch (error) {
                addNotification({
                  context: {
                    message: deleteDialogTarget.message,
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
                setDeleteDialogTarget(null);
              }
            }}
          />
        )}
      </Modal>
    </CustomDeleteActionContext.Provider>
  );
};
