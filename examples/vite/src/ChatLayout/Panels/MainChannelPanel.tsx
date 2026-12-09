import type { Channel as StreamChannel } from 'stream-chat';

import { HeaderStartWithSidebarToggle } from '../../Sidebar/HeaderContent.tsx';
import { ChannelPanel } from './ChannelPanel';

// The channel in the channels view's main slot, with the sidebar toggle in its header.
export const MainChannelPanel = ({ channel }: { channel: StreamChannel }) => (
  <ChannelPanel channel={channel} HeaderStartContent={HeaderStartWithSidebarToggle} />
);
