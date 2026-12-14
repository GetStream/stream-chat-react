import type React from 'react';
import {
  type ComponentPropsWithoutRef,
  createContext,
  forwardRef,
  type PropsWithChildren,
  useContext,
  useMemo,
} from 'react';
import { SCHEDULED_MESSAGE_FAILURE_REASON, SCHEDULED_MESSAGE_STATUS } from 'stream-chat';
import type { LocalScheduledMessage } from 'stream-chat';

import {
  useChatContext,
  useComponentContextIcons,
  useTranslationContext,
} from '../../context';
import { Button } from '../Button';
import { ContextMenuButton, useContextMenuContext } from '../Dialog';
import { useNotificationApi } from '../Notifications';
import {
  SCHEDULED_MESSAGE_NOTIFICATION_TYPE,
  SCHEDULED_MESSAGES_EMITTER,
} from './constants';
import { getChannelByCid } from './utils';

export type DefaultScheduledMessageActionType =
  | 'copyMessageText'
  | 'delete'
  | 'edit'
  | 'reschedule'
  | 'sendNow';

/** A dialog a scheduled message's action opens: the Delete confirmation or the time picker. */
export type ScheduledMessageItemDialog = 'delete' | 'reschedule';

/** A notification an action raises: its text and type. */
export type ScheduledMessageActionNotification = { message: string; type: string };

/** What the actions of one scheduled message read; provided by `ScheduledMessageItem`. */
export type ScheduledMessageActionsContextValue = {
  /**
   * Whether the message's channel lets the user schedule it (or send a failed one again). Unknown
   * for a channel that is not loaded, and then `true`. While it is `false`, as in a frozen channel,
   * the default edit, reschedule, send now and delete actions stay focusable but do nothing,
   * described by `editUnavailableDescriptionId`.
   */
  canEdit: boolean;
  /** The ID of the element that says why the actions changing the message are unavailable. */
  editUnavailableDescriptionId: string;
  /**
   * A request changing the message is running, started from its actions or anywhere else. The
   * default actions stay focusable but do nothing meanwhile.
   */
  isLocked: boolean;
  /** Opens one of the item's dialogs. */
  openDialog: (dialog: ScheduledMessageItemDialog) => void;
  /**
   * Runs a request for the message, locking its actions meanwhile. A failure is reported as an error
   * notification, translated from the error where possible; a success only when given.
   */
  runRequest: (
    request: () => Promise<unknown>,
    failure: ScheduledMessageActionNotification,
    success?: ScheduledMessageActionNotification,
  ) => Promise<void>;
  scheduledMessage: LocalScheduledMessage;
  /** Opens the message in the composer; without it no edit action is offered. */
  openInComposer?: (scheduledMessage: LocalScheduledMessage) => void;
};

const ScheduledMessageActionsContext = createContext<
  ScheduledMessageActionsContextValue | undefined
>(undefined);

export const ScheduledMessageActionsContextProvider = ({
  children,
  value,
}: PropsWithChildren<{ value: ScheduledMessageActionsContextValue }>) => (
  <ScheduledMessageActionsContext.Provider value={value}>
    {children}
  </ScheduledMessageActionsContext.Provider>
);

export const useScheduledMessageActionsContext = () => {
  const value = useContext(ScheduledMessageActionsContext);
  if (!value) {
    throw new Error(
      'useScheduledMessageActionsContext must be used within ScheduledMessageItem',
    );
  }
  return value;
};

/** What an action's `isVisible` rule is checked against. */
export type ScheduledMessageActionVisibilityFilterParams = {
  scheduledMessage: LocalScheduledMessage;
};

type BaseScheduledMessageActionSetItem = {
  /**
   * Hides the action for a message, e.g. `copyMessageText` without a clipboard. Cannot show an
   * action the base filter removes (by the message's status, or `edit` without `openInComposer`). Shown
   * when omitted.
   */
  isVisible?: (state: ScheduledMessageActionVisibilityFilterParams) => boolean;
  type: DefaultScheduledMessageActionType | (string & {});
};

/** Rendered as a button beside the actions menu's toggle. */
export type QuickScheduledMessageActionSetItem = BaseScheduledMessageActionSetItem & {
  Component: React.ComponentType;
  placement: 'quick';
};

/**
 * Rendered inside the actions menu, so the component can close it with `closeMenu` from
 * `useContextMenuContext()`.
 */
export type DropdownScheduledMessageActionSetItem = BaseScheduledMessageActionSetItem & {
  Component: React.ComponentType;
  placement: 'dropdown';
};

/**
 * The button that opens the actions menu, rendered while at least one `dropdown` item passes the
 * filter. A `forwardRef` component that spreads the props it gets onto its button: the menu anchors
 * to the ref and the props open it.
 */
export type QuickDropdownToggleScheduledMessageActionSetItem = {
  Component: React.ForwardRefExoticComponent<
    ComponentPropsWithoutRef<'button'> & React.RefAttributes<HTMLButtonElement>
  >;
  placement: 'quick-dropdown-toggle';
};

export type ScheduledMessageActionSetItem =
  | QuickScheduledMessageActionSetItem
  | DropdownScheduledMessageActionSetItem
  | QuickDropdownToggleScheduledMessageActionSetItem;

/** The built-in action types each status allows; a type of another name is not restricted. */
const getAllowedDefaultActionTypes = ({
  failure_reason,
  status,
}: LocalScheduledMessage): DefaultScheduledMessageActionType[] => {
  if (status === SCHEDULED_MESSAGE_STATUS.Sending) return [];
  if (status !== SCHEDULED_MESSAGE_STATUS.Failed) {
    return ['edit', 'reschedule', 'sendNow', 'delete'];
  }
  // a message to a deleted channel can only be copied before it goes
  return failure_reason === SCHEDULED_MESSAGE_FAILURE_REASON.ChannelDeleted
    ? ['copyMessageText', 'delete']
    : ['edit', 'reschedule', 'delete'];
};

const DEFAULT_ACTION_TYPES: ReadonlySet<string> =
  new Set<DefaultScheduledMessageActionType>([
    'copyMessageText',
    'delete',
    'edit',
    'reschedule',
    'sendNow',
  ]);

/**
 * Drops the actions a scheduled message's status rules out: none while it is sending; edit,
 * reschedule, send now and delete while it waits; edit, reschedule and delete once it failed, or
 * copy and delete once its channel was deleted. `edit` also needs `openInComposer`. An action of another type passes
 * these rules. An action they allow still shows only while its own `isVisible` holds. The menu
 * toggle is always kept. Reads the message from `useScheduledMessageActionsContext()`.
 *
 * @param scheduledMessageActionSet - Actions to filter.
 * @returns The actions to show.
 */
export const useBaseScheduledMessageActionSetFilter = (
  scheduledMessageActionSet: ScheduledMessageActionSetItem[],
) => {
  const { openInComposer, scheduledMessage } = useScheduledMessageActionsContext();
  const canOpenInComposer = !!openInComposer;

  return useMemo(() => {
    const allowedTypes = getAllowedDefaultActionTypes(scheduledMessage);
    const visibilityFilterParams: ScheduledMessageActionVisibilityFilterParams = {
      scheduledMessage,
    };

    const passesBaseRule = ({ type }: { type: string }) =>
      !DEFAULT_ACTION_TYPES.has(type) ||
      (allowedTypes.includes(type as DefaultScheduledMessageActionType) &&
        (type !== 'edit' || canOpenInComposer));

    return scheduledMessageActionSet.filter(
      (action) =>
        action.placement === 'quick-dropdown-toggle' ||
        (passesBaseRule(action) &&
          (!action.isVisible || action.isVisible(visibilityFilterParams))),
    );
  }, [canOpenInComposer, scheduledMessage, scheduledMessageActionSet]);
};

/** Keeps an unavailable edit action focusable, so the reason it is unavailable can be read. */
const useEditActionProps = () => {
  const {
    canEdit,
    editUnavailableDescriptionId,
    isLocked,
    openInComposer,
    scheduledMessage,
  } = useScheduledMessageActionsContext();
  return {
    edit: () => {
      if (canEdit && !isLocked) openInComposer?.(scheduledMessage);
    },
    unavailableProps: canEdit
      ? undefined
      : {
          'aria-describedby': editUnavailableDescriptionId,
          'aria-disabled': true as const,
        },
  };
};

const QuickDropdownToggle = forwardRef<
  HTMLButtonElement,
  ComponentPropsWithoutRef<'button'>
>(function QuickDropdownToggle({ onClick, ...props }, ref) {
  const { t } = useTranslationContext();
  const { IconMore } = useComponentContextIcons();
  const { isLocked } = useScheduledMessageActionsContext();
  return (
    <Button
      appearance='ghost'
      aria-disabled={isLocked || undefined}
      aria-haspopup='menu'
      aria-label={t(
        'scheduledMessages.openScheduledMessageActions.ariaLabel',
        'Open scheduled message actions',
      )}
      circular
      className='str-chat__scheduled-message-actions-button'
      data-testid='scheduled-message-actions-button'
      ref={ref}
      size='xs'
      variant='secondary'
      {...props}
      onClick={(event) => {
        if (!isLocked) onClick?.(event);
      }}
    >
      <IconMore />
    </Button>
  );
});

const QuickEdit = () => {
  const { t } = useTranslationContext();
  const { IconEdit } = useComponentContextIcons();
  const { isLocked } = useScheduledMessageActionsContext();
  const { edit, unavailableProps } = useEditActionProps();
  return (
    <Button
      appearance='ghost'
      aria-disabled={isLocked || undefined}
      aria-label={t('scheduledMessages.edit', 'Edit')}
      circular
      className='str-chat__scheduled-message-actions-button'
      data-testid='scheduled-message-edit-button'
      {...unavailableProps}
      onClick={edit}
      size='xs'
      variant='secondary'
    >
      <IconEdit />
    </Button>
  );
};

const DropdownEdit = () => {
  const { t } = useTranslationContext();
  const { IconClock } = useComponentContextIcons();
  const { closeMenu } = useContextMenuContext();
  const { canEdit } = useScheduledMessageActionsContext();
  const { edit, unavailableProps } = useEditActionProps();
  return (
    <ContextMenuButton
      data-testid='scheduled-message-action-edit'
      Icon={IconClock}
      {...unavailableProps}
      onClick={() => {
        if (!canEdit) return;
        closeMenu();
        edit();
      }}
    >
      {t('scheduledMessages.editReschedule', 'Edit & reschedule')}
    </ContextMenuButton>
  );
};

const DropdownReschedule = () => {
  const { t } = useTranslationContext();
  const { IconClock } = useComponentContextIcons();
  const { closeMenu } = useContextMenuContext();
  const { canEdit, openDialog } = useScheduledMessageActionsContext();
  const { unavailableProps } = useEditActionProps();
  return (
    <ContextMenuButton
      data-testid='scheduled-message-action-reschedule'
      Icon={IconClock}
      {...unavailableProps}
      onClick={() => {
        if (!canEdit) return;
        closeMenu();
        openDialog('reschedule');
      }}
    >
      {t('scheduledMessages.reschedule', 'Reschedule')}
    </ContextMenuButton>
  );
};

const DropdownSendNow = () => {
  const { t } = useTranslationContext();
  const { client } = useChatContext();
  const { IconSend } = useComponentContextIcons();
  const { closeMenu } = useContextMenuContext();
  const { canEdit, runRequest, scheduledMessage } = useScheduledMessageActionsContext();
  const { unavailableProps } = useEditActionProps();
  return (
    <ContextMenuButton
      data-testid='scheduled-message-action-sendNow'
      Icon={IconSend}
      {...unavailableProps}
      onClick={() => {
        if (!canEdit) return;
        closeMenu();
        void runRequest(
          () =>
            getChannelByCid(
              client,
              scheduledMessage.cid,
            ).messageOperations.sendScheduledMessageNow(scheduledMessage.id),
          {
            message: t(
              'scheduledMessages.couldntSendTheMessageTryAgain',
              "Couldn't send the message. Try again",
            ),
            type: SCHEDULED_MESSAGE_NOTIFICATION_TYPE.sendNowFailed,
          },
          {
            message: t(
              'scheduledMessages.scheduledMessageSent',
              'Scheduled message sent',
            ),
            type: SCHEDULED_MESSAGE_NOTIFICATION_TYPE.sendNowSucceeded,
          },
        );
      }}
    >
      {t('scheduledMessages.sendNow', 'Send now')}
    </ContextMenuButton>
  );
};

const DropdownCopyMessageText = () => {
  const { t } = useTranslationContext();
  const { IconCopy } = useComponentContextIcons();
  const { closeMenu } = useContextMenuContext();
  const { addNotification } = useNotificationApi();
  const { scheduledMessage } = useScheduledMessageActionsContext();
  return (
    <ContextMenuButton
      data-testid='scheduled-message-action-copyMessageText'
      Icon={IconCopy}
      onClick={() => {
        closeMenu();
        // reported, as copying may be the only way to keep the text of a message that can't be sent
        navigator.clipboard
          .writeText(scheduledMessage.message.text ?? '')
          .catch((error: unknown) =>
            addNotification({
              emitter: SCHEDULED_MESSAGES_EMITTER,
              error: error instanceof Error ? error : new Error(String(error)),
              message: t(
                'scheduledMessages.couldntCopyTheText',
                "Couldn't copy the text",
              ),
              severity: 'error',
              type: SCHEDULED_MESSAGE_NOTIFICATION_TYPE.copyFailed,
            }),
          );
      }}
    >
      {t('scheduledMessages.copyText', 'Copy text')}
    </ContextMenuButton>
  );
};

const DropdownDelete = () => {
  const { t } = useTranslationContext();
  const { IconDelete } = useComponentContextIcons();
  const { closeMenu } = useContextMenuContext();
  const { canEdit, openDialog } = useScheduledMessageActionsContext();
  const { unavailableProps } = useEditActionProps();
  return (
    <ContextMenuButton
      data-testid='scheduled-message-action-delete'
      Icon={IconDelete}
      {...unavailableProps}
      onClick={() => {
        if (!canEdit) return;
        closeMenu();
        openDialog('delete');
      }}
      variant='destructive'
    >
      {t('scheduledMessages.delete', 'Delete')}
    </ContextMenuButton>
  );
};

export const DefaultScheduledMessageActionComponents = {
  dropdown: {
    CopyMessageText: DropdownCopyMessageText,
    Delete: DropdownDelete,
    Edit: DropdownEdit,
    Reschedule: DropdownReschedule,
    SendNow: DropdownSendNow,
  },
  quick: {
    DropdownToggle: QuickDropdownToggle,
    Edit: QuickEdit,
  },
};

/**
 * The actions `ScheduledMessageItem` renders by default: an edit button beside the menu, and the
 * rest in the menu. A failed message is edited or rescheduled into a new scheduled message.
 * Each item's `isVisible` holds the action's own rule; the message's status is checked by
 * `useBaseScheduledMessageActionSetFilter` and cannot be overridden.
 */
export const defaultScheduledMessageActionSet: ScheduledMessageActionSetItem[] = [
  {
    Component: DefaultScheduledMessageActionComponents.quick.DropdownToggle,
    placement: 'quick-dropdown-toggle',
  },
  {
    Component: DefaultScheduledMessageActionComponents.quick.Edit,
    placement: 'quick',
    type: 'edit',
  },
  {
    Component: DefaultScheduledMessageActionComponents.dropdown.Reschedule,
    placement: 'dropdown',
    type: 'reschedule',
  },
  {
    Component: DefaultScheduledMessageActionComponents.dropdown.SendNow,
    placement: 'dropdown',
    type: 'sendNow',
  },
  {
    Component: DefaultScheduledMessageActionComponents.dropdown.CopyMessageText,
    // nothing to copy, or nowhere to copy it to (an insecure page, or no Clipboard API)
    isVisible: ({ scheduledMessage }) =>
      !!scheduledMessage.message.text &&
      typeof navigator !== 'undefined' &&
      !!navigator.clipboard,
    placement: 'dropdown',
    type: 'copyMessageText',
  },
  {
    Component: DefaultScheduledMessageActionComponents.dropdown.Delete,
    placement: 'dropdown',
    type: 'delete',
  },
];
