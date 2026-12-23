import type { TextComposerState } from 'stream-chat';
import {
  AttachmentSelector,
  AudioRecorder,
  CommandChip,
  MessageComposerActions,
  MessageComposerPreviews,
  TextareaComposer,
  useMessageComposerContext,
  useMessageComposerController,
  useStateStore,
  WithDragAndDropUpload,
} from 'stream-chat-react';
import { AlsoSendInChannel } from './AlsoSendInChannel';
import './CustomMessageComposer.css';

const commandSelector = ({ command }: TextComposerState) => ({ command });

export const CustomMessageComposer = () => {
  const { recordingController } = useMessageComposerContext();
  const messageComposer = useMessageComposerController();
  const { command } = useStateStore(messageComposer.textComposer.state, commandSelector);

  // While the user records a voice message, the recorder takes the composer's place.
  if (recordingController.recordingState) return <AudioRecorder />;

  return (
    // Channel and Thread stack a drop zone placed directly inside them in a column.
    // This wrapper keeps the composer's row out of that rule; it needs no styles of its own.
    <div className='cookbook-composer-root'>
      <WithDragAndDropUpload className='cookbook-composer' component='div'>
        {!command && <AttachmentSelector />}
        <div className='cookbook-composer__center'>
          {/* The message being edited or quoted, the voice recording, attachments, link previews
              and the location, each only while there is one. */}
          <MessageComposerPreviews />
          <div className='cookbook-composer__input'>
            {command && <CommandChip command={command} />}
            <TextareaComposer />
          </div>
          <AlsoSendInChannel />
        </div>
        <MessageComposerActions />
      </WithDragAndDropUpload>
    </div>
  );
};
