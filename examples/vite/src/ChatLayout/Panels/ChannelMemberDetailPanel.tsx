import { useCallback } from 'react';
import type { ReactNode } from 'react';
import type { Channel as StreamChannel } from 'stream-chat';
import { asDynamicKey, Prompt, useTranslationContext } from 'stream-chat-react';
import { useChatViewNavigation } from 'stream-chat-react/slot-layout';
import {
  ChannelDetailProvider,
  ChannelMemberDetail,
} from 'stream-chat-react/channel-detail';

import { useHasContentBeneath } from '../hooks';
import { useChannelMember } from '../MemberDetail';
import { SecondarySlotSurface } from './SecondarySlotSurface';

type PanelControls = {
  onBack?: () => void;
  onClose: () => void;
};

// The panel's frame while there is no member detail to show: the member detail's header, so the
// panel can be closed (or stepped back from) while the member loads or when there is none.
const MemberPanelPrompt = ({
  bodyClassName,
  children,
  onBack,
  onClose,
}: PanelControls & { bodyClassName: string; children: ReactNode }) => {
  const { t } = useTranslationContext();
  return (
    <Prompt.Root className='app-member-detail-panel'>
      <Prompt.Header
        close={onClose}
        goBack={onBack}
        title={t(asDynamicKey('viteExample.memberDetail.title'), 'Member details')}
      />
      <Prompt.Body className={bodyClassName}>{children}</Prompt.Body>
    </Prompt.Root>
  );
};

// Shown while the member loads: the member detail's shape (avatar, name, status and actions) with
// the shimmer of the SDK's channel list skeleton.
const MemberLoading = (controls: PanelControls) => (
  <MemberPanelPrompt {...controls} bodyClassName='app-member-detail-panel__loading'>
    <div aria-hidden='true' className='app-member-detail-panel__skeleton'>
      <div className='app-member-detail-panel__skeleton-profile'>
        <div className='app-member-detail-panel__skeleton-avatar' />
        <div className='app-member-detail-panel__skeleton-name' />
        <div className='app-member-detail-panel__skeleton-status' />
      </div>
      <div className='app-member-detail-panel__skeleton-actions'>
        <div className='app-member-detail-panel__skeleton-action' />
        <div className='app-member-detail-panel__skeleton-action' />
        <div className='app-member-detail-panel__skeleton-action' />
        <div className='app-member-detail-panel__skeleton-action' />
      </div>
    </div>
  </MemberPanelPrompt>
);

// Shown when the channel has no member with the user's id (they left it, or a link names someone
// who never was). The panel stays open until it is closed, like any other panel, so it never closes
// what a layer shows above it.
const MemberNotFound = (controls: PanelControls) => {
  const { t } = useTranslationContext();
  return (
    <MemberPanelPrompt {...controls} bodyClassName='app-member-detail-panel__not-found'>
      {t(asDynamicKey('viteExample.memberDetail.notFound'), 'Member not found')}
    </MemberPanelPrompt>
  );
};

// A member's profile in the secondary slot, opened with a ⌘/ctrl-click on a message avatar or a
// mention, or restored from the URL. The member is looked up in `channel`, the channel the profile
// was opened from (see `ChannelMemberSource`), so the panel does not depend on what the other slots
// show. Back is offered while it covers something; back and close both reveal it.
export const ChannelMemberDetailPanel = ({
  channel,
  slot,
  userId,
}: {
  channel: StreamChannel;
  slot: string;
  userId: string;
}) => {
  const { close } = useChatViewNavigation();
  const member = useChannelMember(channel, userId);
  const hasContentBeneath = useHasContentBeneath(slot);
  const onClose = useCallback(() => close(slot), [close, slot]);
  const onBack = hasContentBeneath ? onClose : undefined;

  return (
    <SecondarySlotSurface>
      {member === undefined ? (
        <MemberLoading onBack={onBack} onClose={onClose} />
      ) : member === null ? (
        <MemberNotFound onBack={onBack} onClose={onClose} />
      ) : (
        // `ChannelMemberDetail` is built for the ChannelDetail navigator: its member actions read
        // the channel from `ChannelDetailProvider`, and its header's close button calls `onClose`.
        <ChannelDetailProvider channel={channel} onClose={onClose}>
          <ChannelMemberDetail layout='inline' member={member} onBack={onBack} />
        </ChannelDetailProvider>
      )}
    </SecondarySlotSurface>
  );
};
