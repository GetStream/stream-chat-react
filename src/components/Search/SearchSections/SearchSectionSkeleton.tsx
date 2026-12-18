import clsx from 'clsx';
import React from 'react';

export type SearchSectionSkeletonProps = {
  /** The compact rows of the people section. */
  compact?: boolean;
  /** How many rows. */
  rows: number;
};

/** Loading rows of a search section, hidden from assistive technology. */
export const SearchSectionSkeleton = ({ compact, rows }: SearchSectionSkeletonProps) => (
  <div
    aria-hidden='true'
    className={clsx('str-chat__search-section__skeleton', {
      'str-chat__search-section__skeleton--compact': compact,
    })}
    data-testid='search-section-skeleton'
  >
    {Array.from({ length: rows }, (_, index) => (
      <div className='str-chat__search-section__skeleton-row' key={index}>
        <div className='str-chat__search-section__skeleton-avatar' />
        <div className='str-chat__search-section__skeleton-lines'>
          <div className='str-chat__search-section__skeleton-line str-chat__search-section__skeleton-line--title' />
          <div className='str-chat__search-section__skeleton-line str-chat__search-section__skeleton-line--subtitle' />
        </div>
        {!compact && <div className='str-chat__search-section__skeleton-meta' />}
      </div>
    ))}
  </div>
);
