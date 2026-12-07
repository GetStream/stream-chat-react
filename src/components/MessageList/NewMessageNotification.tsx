import React from 'react';

import { useTranslationContext } from '../../context/TranslationContext';
import { getNewMessageNotificationLabel } from './utils';

export type NewMessageNotificationProps = {
  /**
   * Text to show. The message lists build it from `newMessageCount`; without it, the default
   * component builds the same label itself.
   */
  label?: string;
  /** Renders nothing when falsy. */
  showNotification?: boolean;
  /** Number of new messages since the user scrolled up. The label shows it when above 0. */
  newMessageCount?: number;
};

const UnMemoizedNewMessageNotification = (props: NewMessageNotificationProps) => {
  const { label: labelFromProps, newMessageCount = 0, showNotification } = props;

  const { t } = useTranslationContext();

  if (!showNotification) return null;

  const label = labelFromProps ?? getNewMessageNotificationLabel(newMessageCount, t);

  return (
    <div className='str-chat__new-message-notification'>
      <div
        aria-atomic='true'
        aria-live='polite'
        className='str-chat__message-notification__label'
        data-testid='message-notification'
        role='status'
      >
        {label}
      </div>
    </div>
  );
};

export const NewMessageNotification = React.memo(
  UnMemoizedNewMessageNotification,
) as typeof UnMemoizedNewMessageNotification;
