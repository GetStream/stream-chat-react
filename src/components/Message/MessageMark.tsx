import React from 'react';
import type { ChannelConfig } from 'stream-chat';

import { PLAYED_MARK_TYPE } from './constants';
import { formatPlayedCount, getPlayedCount, isMessageDeleted } from './utils';
import { useChannel, useMessageContext, useTranslationContext } from '../../context';
import { useIsDmChannel } from '../../hooks';
import { useStateStore } from '../../store';

export type MessageMarkProps = {
  /**
   * Renders the mark as a button that calls this, for instance to open a list of who played the
   * message. Without it, the mark is plain text.
   */
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
};

const markTypesSelector = ({ markTypes }: ChannelConfig) => ({ markTypes });

const PlayedMark = ({
  onClick,
  playedCount,
}: MessageMarkProps & { playedCount: number }) => {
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
          className='str-chat__message-mark__button'
          onClick={onClick}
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
    </span>
  );
};

/**
 * The played state of the current user's message, once another user played its audio: "Played" in
 * a direct message, "Played by" and the count (capped at 99+) in any other channel. Renders nothing
 * until someone played it, or when the channel type has no `played` mark. The mark belongs to the
 * message, not to an attachment: with several voice recordings or audio files in one message,
 * playing any of them counts, and the count is of users, not of plays.
 */
export const MessageMark = ({ onClick }: MessageMarkProps) => {
  const { isMyMessage, message } = useMessageContext();

  const playedCount = getPlayedCount(message);
  const isOwnPlayedMessage =
    isMyMessage() && !isMessageDeleted(message) && playedCount > 0;

  if (!isOwnPlayedMessage) return null;

  return <PlayedMark onClick={onClick} playedCount={playedCount} />;
};
