import {
  ChannelListItemActionButtons,
  defaultChannelActionSet,
  markUnreadChannelAction,
} from 'stream-chat-react';

// The row menu with "Mark as Unread" ("Mark as Read" on a channel already marked unread), placed
// before "Leave Channel". The action is not in `defaultChannelActionSet`: it needs soft unread
// enabled for the app, which the client cannot detect, so an app opts in by adding it to the set.
const customChannelActionSet = defaultChannelActionSet.flatMap((item) =>
  'type' in item && item.type === 'leave' ? [markUnreadChannelAction, item] : [item],
);

export const CustomChannelListItemActionButtons = () => (
  <ChannelListItemActionButtons channelActionSet={customChannelActionSet} />
);
