import clsx from 'clsx';
import React, {
  type MouseEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { nsToDate, SCHEDULED_MESSAGE_STATUS } from 'stream-chat';
import type { ChannelDataState, LocalScheduledMessage } from 'stream-chat';

import {
  useChatContext,
  useComponentContext,
  useComponentContextIcons,
  useTranslationContext,
} from '../../context';
import { ChannelAvatar } from '../Avatar';
import { useChannelCapabilities } from '../Channel/hooks/useChannelCapabilities';
import { useIsMounted } from '../Channel/hooks/useIsMounted';
import { useChannelPreviewInfo } from '../ChannelListItem/hooks/useChannelPreviewInfo';
import { ContextMenu, useDialogIsOpen, useDialogOnNearestManager } from '../Dialog';
import { useSplitActionSet } from '../Chat/hooks/useSplitActionSet';
import { GlobalModal } from '../Modal';
import { useNotificationApi } from '../Notifications';
import { useStateStore } from '../../store';
import { SummarizedMessagePreview } from '../SummarizedMessagePreview';
import { useStableId } from '../UtilityComponents/useStableId';
import { VisuallyHidden } from '../VisuallyHidden';
import { useScheduledMessagePreview } from './hooks/useScheduledMessagePreview';
import { useRescheduleDialogProps } from './hooks/useRescheduleDialogProps';
import { ScheduledMessageDeleteAlert as DefaultScheduledMessageDeleteAlert } from './ScheduledMessageDeleteAlert';
import { ScheduleTimeDialog as DefaultScheduleTimeDialog } from './ScheduleTimeDialog';
import {
  defaultScheduledMessageActionSet,
  ScheduledMessageActionsContextProvider,
  useBaseScheduledMessageActionSetFilter,
  useScheduledMessageActionsContext,
} from './ScheduledMessageActions';
import type {
  ScheduledMessageActionsContextValue,
  ScheduledMessageActionSetItem,
  ScheduledMessageItemDialog,
} from './ScheduledMessageActions';
import {
  SCHEDULE_MESSAGE_CAPABILITY,
  SCHEDULED_MESSAGE_NOTIFICATION_TYPE,
  SCHEDULED_MESSAGES_EMITTER,
} from './constants';
import {
  getScheduledMessageErrorKey,
  SCHEDULED_MESSAGE_ERROR_TRANSLATIONS,
  SCHEDULED_MESSAGE_FAILURE_REASON_TRANSLATIONS,
} from './translations';
import {
  getChannelByCid,
  getChannelDisplayStateFromSummary,
  getFocusTargetAfterRowRemoval,
  isFailedScheduledMessage,
  isScheduledMessageRequestInFlight,
} from './utils';

const selectHasKnownCapabilities = ({ data }: ChannelDataState) => ({
  hasKnownCapabilities: Array.isArray(data?.own_capabilities),
});

const ROW_INTERACTIVE_ELEMENT_SELECTOR = 'a, button, input, textarea, [role="menu"]';

const isClickOnRowItself = ({ currentTarget, target }: MouseEvent<HTMLElement>) =>
  target instanceof Element &&
  currentTarget.contains(target) &&
  !target.closest(ROW_INTERACTIVE_ELEMENT_SELECTOR);

export type ScheduledMessageItemProps = {
  scheduledMessage: LocalScheduledMessage;
  /** Opens the message in the composer; without it the list offers no edit action. */
  openInComposer?: (scheduledMessage: LocalScheduledMessage) => void;
  /**
   * The message's actions, in render order. Defaults to `defaultScheduledMessageActionSet`;
   * filter, reorder or extend it. Filtered by `useBaseScheduledMessageActionSetFilter`.
   */
  scheduledMessageActionSet?: ScheduledMessageActionSetItem[];
};

/** A scheduled message: when it is sent, where, its status and what can be done with it. */
export const ScheduledMessageItem = ({
  openInComposer,
  scheduledMessage,
  scheduledMessageActionSet = defaultScheduledMessageActionSet,
}: ScheduledMessageItemProps) => {
  const { t } = useTranslationContext();
  const { client } = useChatContext();
  const { IconExclamationTriangleFill, IconLoading, IconUsers } =
    useComponentContextIcons();
  const {
    Modal = GlobalModal,
    ScheduledMessageDeleteAlert = DefaultScheduledMessageDeleteAlert,
    ScheduleTimeDialog = DefaultScheduleTimeDialog,
  } = useComponentContext();
  const { addNotification } = useNotificationApi();
  const isMounted = useIsMounted();

  const { cid, failure_reason, id, scheduled_at, status } = scheduledMessage;
  // an action creates the instance it needs
  const loadedChannel = client.channelManager.get(cid);
  const fallbackChannelDisplayState = useMemo(
    () => getChannelDisplayStateFromSummary(scheduledMessage.channel),
    [scheduledMessage.channel],
  );
  const {
    avatarName,
    displayImage,
    displayTitle,
    groupChannelDisplayInfo,
    isGroupChannel,
  } = useChannelPreviewInfo({
    channel: loadedChannel,
    fallbackDisplayState: fallbackChannelDisplayState,
  });
  const capabilities = useChannelCapabilities({ channel: loadedChannel });
  const { hasKnownCapabilities = false } =
    useStateStore(loadedChannel?.state, selectHasKnownCapabilities) ?? {};
  const editUnavailableId = useStableId();
  const getChannel = () => getChannelByCid(client, cid);
  const previewMessage = useScheduledMessagePreview(scheduledMessage);
  const rescheduleDialogProps = useRescheduleDialogProps({
    previewMessage,
    scheduledMessage,
  });
  const sendTime = nsToDate(scheduled_at);
  const isFailed = isFailedScheduledMessage(scheduledMessage);
  const isSending = status === SCHEDULED_MESSAGE_STATUS.Sending;
  const isThreadReply = !!scheduledMessage.message.parent_id;
  const failureReasonTranslation = failure_reason
    ? SCHEDULED_MESSAGE_FAILURE_REASON_TRANSLATIONS[failure_reason]
    : undefined;
  const failureReasonText =
    failureReasonTranslation === null
      ? undefined
      : (failureReasonTranslation?.(t) ??
        t('scheduledMessages.couldntSendTryAgain', "Couldn't send. Try again"));
  // a pending message is saved by scheduling it, a failed one is scheduled or sent again; a frozen
  // channel allows neither. Unknown until the channel is loaded, so left on until then.
  const canEdit =
    !hasKnownCapabilities ||
    capabilities.has(SCHEDULE_MESSAGE_CAPABILITY) ||
    (isFailed && capabilities.has('send-message'));

  const rowRef = useRef<HTMLDivElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const [openDialog, setOpenDialog] = useState<ScheduledMessageItemDialog>();
  const isDialogOpenRef = useRef(false);
  const [isRequestRunning, setIsRequestRunning] = useState(false);
  const isLocked =
    isRequestRunning || isScheduledMessageRequestInFlight(scheduledMessage);

  const closeDialog = () => {
    setOpenDialog(undefined);
    requestAnimationFrame(() => menuButtonRef.current?.focus());
  };

  const runRequest: ScheduledMessageActionsContextValue['runRequest'] = async (
    request,
    failure,
    success,
  ) => {
    setIsRequestRunning(true);
    try {
      await request();
      if (success) {
        addNotification({
          emitter: SCHEDULED_MESSAGES_EMITTER,
          severity: 'success',
          ...success,
        });
      }
    } catch (error) {
      const errorKey = getScheduledMessageErrorKey(error);
      addNotification({
        emitter: SCHEDULED_MESSAGES_EMITTER,
        error: error as Error,
        severity: 'error',
        ...failure,
        message:
          (errorKey && SCHEDULED_MESSAGE_ERROR_TRANSLATIONS[errorKey]?.(t)) ??
          failure.message,
      });
    } finally {
      if (isMounted.current) setIsRequestRunning(false);
    }
  };

  const openRowMenu = (event: MouseEvent<HTMLDivElement>) => {
    if (!isClickOnRowItself(event)) return;
    if (isSending) {
      addNotification({
        emitter: SCHEDULED_MESSAGES_EMITTER,
        message: t(
          'scheduledMessages.notification.stillSending',
          'Still sending. Try again in a moment.',
        ),
        severity: 'info',
        type: SCHEDULED_MESSAGE_NOTIFICATION_TYPE.stillSending,
      });
      return;
    }
    if (isLocked) return;
    menuButtonRef.current?.click();
  };

  const deleteScheduledMessage = () => {
    closeDialog();
    void runRequest(() => getChannel().messageOperations.deleteScheduledMessage(id), {
      message: t(
        'scheduledMessages.couldntDeleteTheScheduledMessageTryAgain',
        "Couldn't delete the scheduled message. Try again",
      ),
      type: SCHEDULED_MESSAGE_NOTIFICATION_TYPE.deleteFailed,
    });
  };

  useEffect(() => {
    isDialogOpenRef.current = !!openDialog;
  }, [openDialog]);

  useLayoutEffect(
    () => () => {
      const row = rowRef.current;
      if (!row) return;
      const focusTarget = getFocusTargetAfterRowRemoval(row);
      if (row.contains(document.activeElement)) {
        focusTarget?.focus();
        return;
      }
      if (isDialogOpenRef.current) {
        requestAnimationFrame(() => focusTarget?.focus());
      }
    },
    [],
  );

  return (
    <div
      className={clsx('str-chat__scheduled-message-item', {
        'str-chat__scheduled-message-item--failed': isFailed,
      })}
      data-testid='scheduled-message-item'
      onClick={openRowMenu}
      ref={rowRef}
    >
      <time
        className='str-chat__scheduled-message-item__time'
        dateTime={sendTime.toISOString()}
      >
        {t('scheduledMessages.sendTime', 'Send {{ time }}', {
          time: t('timestamp.ScheduledMessageSendTime', { timestamp: sendTime }),
        })}
      </time>
      <ScheduledMessageActionsContextProvider
        value={{
          canEdit,
          editUnavailableDescriptionId: editUnavailableId,
          isLocked,
          openDialog: setOpenDialog,
          openInComposer,
          runRequest,
          scheduledMessage,
        }}
      >
        <ScheduledMessageItemActions
          menuButtonRef={menuButtonRef}
          scheduledMessageActionSet={scheduledMessageActionSet}
        />
      </ScheduledMessageActionsContextProvider>
      {!canEdit && (
        <VisuallyHidden id={editUnavailableId}>
          {t(
            'scheduledMessages.cantSendInThisChannel',
            "Unavailable: you can't send messages in this channel",
          )}
        </VisuallyHidden>
      )}
      <div className='str-chat__scheduled-message-item__body'>
        <ChannelAvatar
          aria-hidden='true'
          displayMembers={groupChannelDisplayInfo.members}
          FallbackIcon={isGroupChannel ? IconUsers : undefined}
          imageUrl={displayImage}
          size='lg'
          userName={avatarName}
        />
        <div className='str-chat__scheduled-message-item__content'>
          <span className='str-chat__scheduled-message-item__channel-name'>
            {displayTitle ?? t('common.unnamedChannel.text', 'Unnamed channel')}
          </span>
          <div className='str-chat__scheduled-message-item__preview'>
            {isThreadReply && (
              <span className='str-chat__scheduled-message-item__thread-reply-label'>
                {t('scheduledMessages.threadReply', 'Thread reply:')}
              </span>
            )}
            <SummarizedMessagePreview latestMessage={previewMessage} />
          </div>
          {status === SCHEDULED_MESSAGE_STATUS.Failed && (
            <span className='str-chat__scheduled-message-item__status str-chat__scheduled-message-item__status--failed'>
              <IconExclamationTriangleFill className='str-chat__scheduled-message-item__status-icon' />
              {failureReasonText}
            </span>
          )}
          {isSending && (
            <span className='str-chat__scheduled-message-item__status'>
              <IconLoading className='str-chat__scheduled-message-item__status-icon' />
              {t('scheduledMessages.sending', 'Sending...')}
            </span>
          )}
        </div>
      </div>
      <Modal
        className='str-chat__reschedule-message-modal'
        initialFocusStrategy='dialog'
        onClose={closeDialog}
        open={openDialog === 'reschedule'}
      >
        {openDialog === 'reschedule' && (
          <ScheduleTimeDialog
            channel={getChannel()}
            close={closeDialog}
            fallbackChannelDisplayState={fallbackChannelDisplayState}
            {...rescheduleDialogProps}
          />
        )}
      </Modal>
      <Modal
        className='str-chat__delete-scheduled-message-modal'
        onClose={closeDialog}
        open={openDialog === 'delete'}
        role='alertdialog'
      >
        {openDialog === 'delete' && (
          <ScheduledMessageDeleteAlert
            channelName={displayTitle}
            onCancel={closeDialog}
            onDelete={deleteScheduledMessage}
            scheduledMessage={scheduledMessage}
          />
        )}
      </Modal>
    </div>
  );
};

/**
 * The `quick` actions beside the `quick-dropdown-toggle` item and the `dropdown` actions in the menu
 * it opens, with Delete set apart. Renders nothing when no quick or dropdown action passes the
 * filter.
 */
const ScheduledMessageItemActions = ({
  menuButtonRef,
  scheduledMessageActionSet,
}: {
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  scheduledMessageActionSet: ScheduledMessageActionSetItem[];
}) => {
  const { t } = useTranslationContext();
  const { ContextMenu: ContextMenuComponent = ContextMenu } = useComponentContext();
  const { scheduledMessage } = useScheduledMessageActionsContext();
  const actions = useBaseScheduledMessageActionSetFilter(scheduledMessageActionSet);
  const { dropdownActionSet, quickActionSet, quickDropdownToggleAction } =
    useSplitActionSet(actions);
  const menuId = `scheduled-message-actions-${scheduledMessage.id}`;
  const { dialog: menu, dialogManager } = useDialogOnNearestManager({ id: menuId });
  const isMenuOpen = useDialogIsOpen(menuId, dialogManager?.id);
  const [referenceElement, setReferenceElement] = useState<HTMLButtonElement | null>(
    null,
  );
  // the item returns focus to the toggle when one of its dialogs closes
  const setToggle = useCallback(
    (element: HTMLButtonElement | null) => {
      menuButtonRef.current = element;
      setReferenceElement(element);
    },
    [menuButtonRef],
  );
  const hasMenu = !!quickDropdownToggleAction && dropdownActionSet.length > 0;

  if (!quickActionSet.length && !hasMenu) return null;

  return (
    <div
      className={clsx('str-chat__scheduled-message-actions', {
        'str-chat__scheduled-message-actions--active': isMenuOpen,
      })}
    >
      {hasMenu && (
        <quickDropdownToggleAction.Component
          aria-expanded={isMenuOpen}
          onClick={() => menu.toggle()}
          ref={setToggle}
        />
      )}
      {quickActionSet.map(({ Component, type }) => (
        <Component key={type} />
      ))}
      {hasMenu && (
        <ContextMenuComponent
          allowFlip
          aria-label={t(
            'scheduledMessages.scheduledMessageActions',
            'Scheduled message actions',
          )}
          className='str-chat__scheduled-message-actions-menu'
          data-testid='scheduled-message-actions-menu'
          dialogManagerId={dialogManager?.id}
          id={menuId}
          onClose={menu.close}
          placement='bottom-end'
          referenceElement={referenceElement}
          tabIndex={-1}
        >
          {dropdownActionSet.map(({ Component, type }, index) => (
            <React.Fragment key={type}>
              {/* Delete stands apart, unless it is the only action */}
              {type === 'delete' && index > 0 && (
                <div className='str-chat__context-menu__separator' role='separator' />
              )}
              <Component />
            </React.Fragment>
          ))}
        </ContextMenuComponent>
      )}
    </div>
  );
};
