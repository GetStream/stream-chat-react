import type { SearchControllerState } from 'stream-chat';
import {
  useChatContext,
  useComponentContextIcons,
  useStateStore,
} from 'stream-chat-react';
import {
  ChatViewSelectorButton,
  type ChatViewSelectorItemProps,
  useChatViewContext,
} from 'stream-chat-react/slot-layout';

const isActiveSelector = ({ isActive }: SearchControllerState) => ({ isActive });

/**
 * Sidebar entry that opens search: it shows the channels view, where search lives, and activates
 * the search controller. The sections view then moves focus to the search field. Selected while
 * search is active.
 */
export const SearchButton = ({ iconOnly = true }: ChatViewSelectorItemProps) => {
  const { searchController } = useChatContext();
  const { IconSearch } = useComponentContextIcons();
  const { setActiveView } = useChatViewContext();
  const { isActive } = useStateStore(searchController.state, isActiveSelector);

  return (
    <ChatViewSelectorButton
      aria-label='Search'
      aria-pressed={isActive}
      Icon={IconSearch}
      iconOnly={iconOnly}
      isActive={isActive}
      onClick={() => {
        setActiveView('channels');
        searchController.activate();
      }}
      text='Search'
    />
  );
};
