import type React from 'react';
import { forwardRef } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import type { ChannelConfig } from 'stream-chat';

import { PLAYED_MARK_TYPE } from './constants';
import { formatPlayedCount, getPlayedCount, isMessageDeleted } from './utils';
import { useChannel, useMessageContext, useTranslationContext } from '../../context';
import { useIsDmChannel } from '../../hooks';
import { useStateStore } from '../../store';

export type MessageMarkProps = Pick<
  ComponentProps<'button'>,
  'aria-controls' | 'aria-expanded' | 'aria-haspopup'
> & {
  /**
   * Rendered inside the mark while it is shown, for instance the popup its button opens: the popup
   * then unmounts with the mark, when the message is deleted or stops being the user's own.
   */
  children?: ReactNode;
  /**
   * Renders the mark as a button that calls this, for instance to open a list of who played the
   * message. Without it, the mark is plain text, and the `aria-*` props and the ref are not used.
   */
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
};

const markTypesSelector = ({ markTypes }: ChannelConfig) => ({ markTypes });

const PlayedMark = forwardRef<
  HTMLButtonElement,
  MessageMarkProps & { playedCount: number }
>(function PlayedMark({ children, onClick, playedCount, ...buttonAriaProps }, ref) {
  const { t } = useTranslationContext();
  const channel = useChannel();

  const { markTypes } = useStateStore(channel.configState, markTypesSelector);
  const isDmChannel = useIsDmChannel({ channel });

  if (!markTypes.includes(PLAYED_MARK_TYPE)) return null;

  const label = isDmChannel
    ? t('message.mark.played.text', 'Played')
    : t('message.mark.playedBy.text', 'Played by {{ playedCount }}', {
        playedCount: formatPlayedCount(playedCount),
      });

  return (
    <span className='str-chat__message-mark' data-testid='message-mark'>
      {onClick ? (
        <button
          {...buttonAriaProps}
          className='str-chat__message-mark__button'
          onClick={onClick}
          ref={ref}
          type='button'
        >
          {label}
        </button>
      ) : (
        <span className='str-chat__message-mark__label'>{label}</span>
      )}
      <span aria-hidden='true' className='str-chat__message-mark__separator'>
        ·
      </span>
      {children}
    </span>
  );
});

/**
 * The played state of the current user's message, once another user played its audio: "Played" in
 * a direct message, "Played by" and the count (capped at 99+) in any other channel. Renders nothing
 * until someone played it, or when the channel type has no `played` mark. The mark belongs to the
 * message, not to an attachment: with several voice recordings or audio files in one message,
 * playing any of them counts, and the count is of users, not of plays. With `onClick`, the ref is
 * the mark's button, for instance to anchor a popup to it.
 */
export const MessageMark = forwardRef<HTMLButtonElement, MessageMarkProps>(
  function MessageMark(props, ref) {
    const { isMyMessage, message } = useMessageContext();

    const playedCount = getPlayedCount(message);
    const isOwnPlayedMessage =
      isMyMessage() && !isMessageDeleted(message) && playedCount > 0;

    if (!isOwnPlayedMessage) return null;

    return <PlayedMark {...props} playedCount={playedCount} ref={ref} />;
  },
);
