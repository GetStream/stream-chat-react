import React, { useEffect } from 'react';
import type { Channel, ChannelStateData, Thread, ThreadState } from 'stream-chat';

import { useStateStore } from '../../store';
import { useChatViewContext } from './ChatView';
import { useSlotChannels, useSlotThreads } from './hooks';
import type { SlotName } from './layoutController/layoutControllerTypes';
import { getChatViewEntityBinding } from './slotBinding';

const pendingDisposalSelector = ({ pendingDisposal }: ChannelStateData) => ({
  pendingDisposal,
});

const threadChannelSelector = ({ channel }: ThreadState) => ({ channel });

/**
 * Empties `slot` once stream-chat disposes of its channel (`channel.pendingDisposal`): the channel
 * was deleted or the current user was removed from it. A hidden channel is not disposed of, so it
 * stays.
 */
const ReleaseWhenDisposed = ({
  channel,
  slot,
  source,
}: {
  channel: Channel;
  slot: SlotName;
  source: Channel | Thread;
}) => {
  const { layoutController } = useChatViewContext();
  const { pendingDisposal } = useStateStore(channel.state, pendingDisposalSelector);

  useEffect(() => {
    if (!pendingDisposal) return;
    const { activeView, layouts } = layoutController.state.getLatestValue();
    const bound = getChatViewEntityBinding(layouts?.[activeView]?.slotBindings[slot]);
    // The slot may already show something else.
    if (bound?.source !== source) return;
    layoutController.release(slot);
  }, [layoutController, pendingDisposal, slot, source]);

  return null;
};

const ReleaseThreadWhenDisposed = ({
  slot,
  thread,
}: {
  slot: SlotName;
  thread: Thread;
}) => {
  const { channel } = useStateStore(thread.state, threadChannelSelector);

  return <ReleaseWhenDisposed channel={channel} slot={slot} source={thread} />;
};

/**
 * Empties every slot whose channel, or whose thread's channel, stream-chat disposed of. Opt-in:
 * mount it once inside `<ChatView>`.
 *
 * ```tsx
 * <ChatView>
 *   <DisposedChannelRelease />
 * </ChatView>
 * ```
 */
export const DisposedChannelRelease = () => (
  <>
    {useSlotChannels().map(({ channel, slot }) => (
      <ReleaseWhenDisposed channel={channel} key={slot} slot={slot} source={channel} />
    ))}
    {useSlotThreads().map(({ slot, thread }) => (
      <ReleaseThreadWhenDisposed key={slot} slot={slot} thread={thread} />
    ))}
  </>
);
