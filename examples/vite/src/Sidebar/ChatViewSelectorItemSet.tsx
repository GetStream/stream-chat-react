import {
  type ChatViewSelectorEntry,
  defaultChatViewSelectorItemSet,
} from 'stream-chat-react/slot-layout';
import { AppSettings } from '../AppSettings';
import { NewConversationButton } from '../NewConversation';
import { SearchButton } from './SearchButton';
import { UserProfileButton } from '../UserProfile';
import { UserSwitcherButton } from '../UserSwitcher';

export const chatViewSelectorItemSet: ChatViewSelectorEntry[] = [
  ...defaultChatViewSelectorItemSet,
  // Opens search, for the unified search sections view; see `searchUi` in the app settings.
  { Component: SearchButton, type: 'search' },
  { Component: NewConversationButton, type: 'new-conversation' },
  { Component: AppSettings, type: 'settings' },
  { Component: UserSwitcherButton, type: 'switch-user' },
  { Component: UserProfileButton, type: 'profile' },
];
