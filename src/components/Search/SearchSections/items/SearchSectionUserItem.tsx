import React, { useMemo } from 'react';
import type { ReactNode } from 'react';
import type { UserResponse } from 'stream-chat';

import { useOpenUserSearchResult } from '../../hooks/useOpenUserSearchResult';
import { useSearchResultOpenFeedback } from '../../hooks/useSearchResultOpenFeedback';
import { Avatar as DefaultAvatar } from '../../../Avatar';
import {
  extractDisplayInfo as defaultExtractDisplayInfo,
  toAvatarProps,
} from '../../../Avatar/utils';
import { ListItemLayout } from '../../../ListItemLayout';
import { useStableId } from '../../../UtilityComponents/useStableId';
import { useComponentContext } from '../../../../context';

export type SearchSectionUserItemProps = {
  /** The user search result. */
  item: UserResponse;
  /**
   * Returns the row's second line. Defaults to "@" and the user's `name`. When it returns nothing
   * (`undefined`, `null`, `false` or an empty string), the row has no second line.
   */
  getSubtitle?: (user: UserResponse) => ReactNode;
};

const defaultGetSubtitle = (user: UserResponse): ReactNode =>
  user.name ? `@${user.name}` : undefined;

const isEmptyNode = (node: ReactNode) =>
  node === undefined || node === null || node === false || node === '';

/**
 * A person row of the search sections view: the user's avatar, name and a second line from
 * `getSubtitle`. Selecting it opens the direct-messaging channel with the user.
 */
export const SearchSectionUserItem = ({
  getSubtitle = defaultGetSubtitle,
  item,
}: SearchSectionUserItemProps) => {
  const { Avatar = DefaultAvatar, extractDisplayInfo = defaultExtractDisplayInfo } =
    useComponentContext();
  const runOpen = useSearchResultOpenFeedback({ emitter: 'SearchSectionUserItem' });
  const openUserResult = useOpenUserSearchResult({
    emitter: 'SearchSectionUserItem',
    runOpen,
    user: item,
  });
  const titleId = useStableId();
  const subtitleId = useStableId();

  const name = item.name || item.id;
  const subtitle = getSubtitle(item);
  const hasSubtitle = !isEmptyNode(subtitle);

  const LeadingSlot = useMemo(
    () =>
      function SearchSectionUserItemAvatar() {
        return (
          <Avatar
            {...toAvatarProps(extractDisplayInfo({ user: item }))}
            aria-hidden='true'
            isOnline={item.online}
            size='md'
          />
        );
      },
    [Avatar, extractDisplayInfo, item],
  );

  const rootProps = useMemo(
    () => ({
      // The name is the label; whatever `getSubtitle` renders is read after it, as a description.
      'aria-describedby': hasSubtitle ? subtitleId : undefined,
      'aria-labelledby': titleId,
      className: 'str-chat__search-section-item str-chat__search-section-item--user',
      'data-testid': 'search-section-user-item',
      onClick: (event: React.MouseEvent) => openUserResult(event),
      role: 'option',
    }),
    [hasSubtitle, openUserResult, subtitleId, titleId],
  );

  return (
    <ListItemLayout
      LeadingSlot={LeadingSlot}
      RootElement='button'
      rootProps={rootProps}
      subtitle={hasSubtitle ? <span id={subtitleId}>{subtitle}</span> : undefined}
      subtitleClassName='str-chat__search-section-item__subtitle'
      title={<span id={titleId}>{name}</span>}
      titleClassName='str-chat__search-section-item__title'
    />
  );
};
