import type { ComponentType } from 'react';
import type { Channel as StreamChannel } from 'stream-chat';
import {
  AIStateIndicator,
  Channel,
  ChannelHeader,
  MessageList,
  TypingIndicator,
  VirtualizedMessageList,
  WithComponents,
  WithDragAndDropUpload,
} from 'stream-chat-react';

import { ReturnToSkipNavigation } from '../../AccessibilityNavigation/ReturnToSkipNavigation.tsx';
import { CHANNEL_MESSAGE_COMPOSER_TEXTAREA_TARGET_ID } from '../../AccessibilityNavigation/skipNavigationTargets';
import { ChannelPreviewOverlay } from '../../ChannelPreviewOverlay/ChannelPreviewOverlay.tsx';
import { ConfigurableMessageComposer } from '../../ConfigurableMessageComposer';
import { ConfiguredAvatarWithChannelDetail } from '../../ChannelDetail';
import { useVirtualizedMessageList } from '../hooks';
import { useMemberDetailClickHandlers } from '../MemberDetail';

// A channel in one of the channels view's slots: its header, message list and composer, inside
// the dropzone so `WithDragAndDropUpload`'s `useChannel` resolves it.
export const ChannelPanel = ({
  channel,
  dropzoneClassName,
  focusComposer,
  HeaderStartContent,
}: {
  channel: StreamChannel;
  dropzoneClassName?: string;
  focusComposer?: boolean;
  HeaderStartContent?: ComponentType;
}) => {
  const virtualized = useVirtualizedMessageList();
  const memberDetailClickHandlers = useMemberDetailClickHandlers(channel);

  return (
    <WithComponents overrides={{ TypingIndicator }}>
      <Channel channel={channel}>
        <WithDragAndDropUpload className={dropzoneClassName}>
          <ChannelHeader
            Avatar={ConfiguredAvatarWithChannelDetail}
            StartContent={HeaderStartContent}
          />
          <div className='app-chat-view__channel-body'>
            {virtualized ? (
              <VirtualizedMessageList groupByUser returnAllReadData />
            ) : (
              <MessageList {...memberDetailClickHandlers} returnAllReadData />
            )}
            <ReturnToSkipNavigation />
            <AIStateIndicator />
            <ConfigurableMessageComposer
              additionalTextareaProps={{
                id: CHANNEL_MESSAGE_COMPOSER_TEXTAREA_TARGET_ID,
              }}
              focus={focusComposer}
            />
            <ChannelPreviewOverlay />
          </div>
        </WithDragAndDropUpload>
      </Channel>
    </WithComponents>
  );
};
