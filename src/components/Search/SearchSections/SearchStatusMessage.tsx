import React from 'react';

import { SearchRetryButton } from './SearchRetryButton';
import { useSearchContext } from '../SearchContext';
import { useComponentContextIcons, useTranslationContext } from '../../../context';

export type SearchStatusMessageProps = {
  /**
   * What the whole search shows: `idle`, the "Start typing to search" hint; `no_results`, nothing
   * was found; `failed`, the search failed.
   */
  status: 'idle' | 'no_results' | 'failed';
  /** A retry of the failed search is running. "Try again" stays drawn and focused meanwhile. */
  isRetrying?: boolean;
  /** Runs the failed search again. With it, a failed search always draws "Try again". */
  retry?: () => void;
  /**
   * Whether a new query can fix the failure (`getSearchStatus()`'s `retryable`), for a replaced
   * component. The default draws "Try again" either way: its text asks the user to try again.
   */
  retryable?: boolean;
  /** The searched text, which the no-results title quotes. */
  searchQuery?: string;
};

/**
 * The message of the whole search in the sections view, centered in the results area: the hint
 * while the field is empty, no results, and a failed search with "Try again". The hint text carries
 * `SearchContext`'s `hintId`, which describes the empty field.
 */
export const SearchStatusMessage = ({
  isRetrying,
  retry,
  searchQuery,
  status,
}: SearchStatusMessageProps) => {
  const { t } = useTranslationContext();
  const { IconMessageBubble } = useComponentContextIcons();
  const { hintId } = useSearchContext();

  let title: string | undefined;
  let text: string;
  if (status === 'idle') {
    text = t('search.resultsPresearch.startTypingSearch.text', 'Start typing to search');
  } else if (status === 'no_results') {
    title = t('search.sections.noResults.title', 'No results for "{{ searchQuery }}"', {
      searchQuery,
    });
    text = t(
      'search.sections.noResults.text',
      'Check the spelling or try a different name.',
    );
  } else {
    title = t('search.sections.searchFailed.title', "Couldn't load results");
    text = t(
      'search.sections.searchFailed.text',
      'Something went wrong. Please try again.',
    );
  }

  return (
    <div
      className={`str-chat__search-status-message str-chat__search-status-message--${status}`}
      data-testid='search-status-message'
    >
      <div aria-hidden='true' className='str-chat__search-status-message__icon'>
        <IconMessageBubble />
      </div>
      {title && <div className='str-chat__search-status-message__title'>{title}</div>}
      <div
        className='str-chat__search-status-message__text'
        id={status === 'idle' ? hintId : undefined}
      >
        {text}
      </div>
      {status === 'failed' && retry && (
        <SearchRetryButton
          className='str-chat__search-status-message__retry-button'
          isRetrying={isRetrying}
          retry={retry}
        />
      )}
    </div>
  );
};
