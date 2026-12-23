import type { MessageComposerState } from 'stream-chat';
import { useMessageComposerController, useStateStore } from 'stream-chat-react';

const alsoSendSelector = ({
  editedMessage,
  showReplyInChannel,
}: MessageComposerState) => ({
  editedMessage,
  showReplyInChannel,
});

export const AlsoSendInChannel = () => {
  const messageComposer = useMessageComposerController();
  const { editedMessage, showReplyInChannel } = useStateStore(
    messageComposer.state,
    alsoSendSelector,
  );

  // Only a new thread reply can also go to the channel. An edited reply keeps where it was sent.
  if (editedMessage || !messageComposer.threadId) return null;

  return (
    <label className='cookbook-composer__also-send'>
      <input
        checked={showReplyInChannel}
        onChange={() => messageComposer.toggleShowReplyInChannel()}
        type='checkbox'
      />
      Also send in channel
    </label>
  );
};
