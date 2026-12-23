import clsx from 'clsx';
import React from 'react';
import type { SearchControllerState } from 'stream-chat';

import { ChannelListHeader as DefaultChannelListHeader } from './ChannelListHeader';
import { ChannelLists } from './ChannelLists';
import { NotificationList as DefaultNotificationList } from '../Notifications';
import { NavigationBackButton } from '../PanelNavigation';
import { Search as DefaultSearch } from '../Search';
import {
  PanelNavigationProvider,
  useActivePanelNavigationEntry,
  useChatContext,
  useComponentContext,
} from '../../context';
import {
  ThemeScopeProvider,
  useIsInThemeScope,
  useThemeScopeClassName,
} from '../../context/ThemeScopeContext';
import { useImageFlagEmojisOnWindowsClass } from '../Channel/hooks/useChannelContainerClasses';
import { useStateStore } from '../../store';

const searchControllerStateSelector = (state: SearchControllerState) => ({
  isActive: state.isActive,
});

/**
 * The `ChannelListHeader` slot. While a view is open in the panel (`usePanelNavigationEntry`), such
 * as search, it shows that view's title, with `NavigationBackButton` as its start content.
 */
const ChannelNavigationHeader = () => {
  const { ChannelListHeader = DefaultChannelListHeader } = useComponentContext();
  const activeEntry = useActivePanelNavigationEntry();
  if (!activeEntry) return <ChannelListHeader />;
  return (
    <ChannelListHeader StartContent={NavigationBackButton} title={activeEntry.title} />
  );
};

/**
 * Channel navigation region: `ChannelListHeader`, `Search` (the bar always, results while active),
 * `ChannelLists` while search is inactive, and the channel-list `NotificationList`. All but
 * `ChannelLists` are `ComponentContext` slots; `ChannelLists` renders the `ChannelList` slot once
 * per paginator. It provides `PanelNavigationProvider`, so a view open in it, such as the search
 * sections, shows its title and back button in the header.
 *
 * Outside `ChatView` the root applies the `str-chat <theme>` scope itself; inside one it inherits
 * `ChatView`'s, since a nested scope would reset overridden design tokens. `customClasses.chat` and
 * `customClasses.channelList` replace the `str-chat` and `str-chat__channel-list` classes.
 */
export const ChannelNavigation = () => {
  const { NotificationList = DefaultNotificationList, Search = DefaultSearch } =
    useComponentContext();
  const { customClasses, searchController } = useChatContext();
  const isInThemeScope = useIsInThemeScope();
  const themeScopeClassName = useThemeScopeClassName();
  const windowsEmojiClass = useImageFlagEmojisOnWindowsClass();
  const { isActive } = useStateStore(
    searchController.state,
    searchControllerStateSelector,
  );

  return (
    <div
      className={clsx(
        !isInThemeScope && themeScopeClassName,
        customClasses?.channelList ?? 'str-chat__channel-list',
        windowsEmojiClass,
      )}
    >
      <ThemeScopeProvider>
        <PanelNavigationProvider>
          <ChannelNavigationHeader />
          <Search />
          {!isActive && <ChannelLists />}
          <NotificationList panel='channel-list' />
        </PanelNavigationProvider>
      </ThemeScopeProvider>
    </div>
  );
};
