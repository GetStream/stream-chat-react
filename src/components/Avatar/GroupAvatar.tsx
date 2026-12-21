import clsx from 'clsx';
import React, { type ComponentPropsWithoutRef, useMemo } from 'react';
import { Avatar, type AvatarProps } from './Avatar';
import { Badge, type BadgeSize } from '../Badge';
import { useComponentContextIcons } from '../../context';

export type GroupAvatarMember = {
  imageUrl?: string;
  userName?: string;
  id?: string;
};

export type GroupAvatarProps = {
  /** Members to show. With more than 4, the first 2 render plus a `+N` badge. Defaults to `[]`. */
  displayMembers?: GroupAvatarMember[];
  /**
   * Member tiles show at `2xl`, `xl` and `lg`. At any other size, 2 or more members show as a single
   * `Avatar` of that size with `FallbackIcon`, which defaults to the `IconUsers` slot here.
   */
  size: '2xl' | 'xl' | 'lg' | (string & {}) | null;
  badgeSize?: BadgeSize;
  /**
   * Icon of the single `Avatar` rendered for fewer than 2 `displayMembers`. It shows when that
   * member has neither an image nor a name to take initials from, or when there is no member.
   * Defaults to the `IconUser` slot. The member tiles rendered for 2 or more members ignore it.
   * At a `size` without member tiles, it replaces the `IconUsers` icon shown for 2 or more members.
   */
  FallbackIcon?: AvatarProps['FallbackIcon'];
  isOnline?: boolean;
} & ComponentPropsWithoutRef<'div'>;

const memberAvatarSizeByGroupSize = new Map<
  GroupAvatarProps['size'],
  AvatarProps['size']
>([
  ['2xl', 'lg'],
  ['xl', 'md'],
  ['lg', 'sm'],
]);

/**
 * Avatar for several users: a single `Avatar` for fewer than 2 members, otherwise up to 4 avatars,
 * or 2 plus a `+N` badge when there are more than 4 members. Sizes without member tiles show a
 * single people icon instead. The tiles are always the default `Avatar`, not the `Avatar` slot:
 * the slot can hold `ChannelAvatar`, which renders `GroupAvatar`.
 */
export const GroupAvatar = ({
  badgeSize,
  className,
  displayMembers = [],
  FallbackIcon,
  isOnline,
  size,
  ...rest
}: GroupAvatarProps) => {
  const { IconUsers } = useComponentContextIcons();

  const displayMembersToRender = useMemo(
    () => (displayMembers.length > 4 ? displayMembers.slice(0, 2) : displayMembers),
    [displayMembers],
  );
  const overflowCount = displayMembers.length - displayMembersToRender.length;

  if (displayMembers.length < 2) {
    const firstUser = displayMembers[0];

    return (
      <Avatar
        className={className}
        FallbackIcon={FallbackIcon}
        imageUrl={firstUser?.imageUrl}
        isOnline={isOnline}
        size={size}
        userName={firstUser?.userName}
        {...rest}
      />
    );
  }

  const memberAvatarSize = memberAvatarSizeByGroupSize.get(size);

  if (!memberAvatarSize) {
    return (
      <Avatar
        className={className}
        FallbackIcon={FallbackIcon ?? IconUsers}
        isOnline={isOnline}
        size={size}
        {...rest}
      />
    );
  }

  return (
    <div
      className={clsx(
        'str-chat__avatar-group',
        {
          'str-chat__avatar-group--offline': typeof isOnline === 'boolean' && !isOnline,
          'str-chat__avatar-group--online': typeof isOnline === 'boolean' && isOnline,
        },
        `str-chat__avatar-group--size-${size}`,
        className,
      )}
      data-testid='group-avatar'
      role='button'
      {...rest}
    >
      {displayMembersToRender.map(({ id, imageUrl, userName }, index) => (
        <Avatar
          imageUrl={imageUrl}
          key={id || `${userName}-${imageUrl}-${index}`}
          size={memberAvatarSize}
          userName={userName}
        />
      ))}
      {typeof overflowCount === 'number' && overflowCount > 0 && (
        <Badge
          className='str-chat__avatar-group__count-badge'
          data-testid='group-avatar-count-badge'
          size={badgeSize}
          variant='counter'
        >
          +{overflowCount}
        </Badge>
      )}
    </div>
  );
};
