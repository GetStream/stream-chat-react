import type { BaseSyntheticEvent } from 'react';
import type { LocalMessage } from 'stream-chat';
import { getRenderTextMentionEntities } from 'stream-chat-react';

/**
 * The user behind the clicked mention. Enter or Space targets the message text, not a mention, so
 * it identifies a user only when the message's one mention is a user.
 */
export const getMentionedUserId = (event: BaseSyntheticEvent, message: LocalMessage) => {
  if (event.type === 'keydown') {
    const [mention, ...otherMentions] = getRenderTextMentionEntities(message);
    if (otherMentions.length || mention?.mentionType !== 'user') return undefined;
    return mention.id;
  }
  return (event.target as HTMLElement).closest<HTMLElement>('[data-user-id]')?.dataset
    .userId;
};

// Whether a click asks to open beside the current content: ⌘ on macOS, ctrl elsewhere.
export const isOpenBesideClick = (event: BaseSyntheticEvent) => {
  const nativeEvent = event.nativeEvent as globalThis.MouseEvent | undefined;
  return !!nativeEvent && (nativeEvent.metaKey || nativeEvent.ctrlKey);
};
