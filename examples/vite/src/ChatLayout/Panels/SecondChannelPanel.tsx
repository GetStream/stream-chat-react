import type { Channel as StreamChannel } from 'stream-chat';

import { ChannelPanel } from './ChannelPanel';

// A 2nd channel in the channels view's secondary slot, opened with a ⌘/ctrl-click in the channel
// list: as the slot's base when it is free, or as a layer over what it holds. The SDK header
// supplies the back and close controls of a channel beside the primary one, so the sidebar toggle
// is left out.
export const SecondChannelPanel = ({ channel }: { channel: StreamChannel }) => (
  <ChannelPanel
    channel={channel}
    dropzoneClassName='str-chat__dropzone-root--thread'
    focusComposer
  />
);
