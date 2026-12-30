import type React from 'react';
import { createContext, useContext } from 'react';
import type { PropsWithChildren } from 'react';
import type { SearchController, SearchSource } from 'stream-chat';
import type { SearchProps } from './Search';
import { requireContext } from '../../context/requireContext';

export type SearchContextValue = {
  searchController: SearchController;
  containerRef: React.RefObject<HTMLDivElement | null>;
  filterButtonsContainerRef: React.RefObject<HTMLDivElement | null>;
  /** Closes "See all": the sections view shows every section again. Set by `Search`. */
  collapseSource?: () => void;
  /** The section open in "See all", in the sections view. Set by `Search`. */
  expandedSource?: SearchSource;
  /**
   * Opens a section in "See all", in the sections view. Without it, a section draws no "See all".
   * Set by `Search`.
   */
  expandSource?: (source: SearchSource) => void;
  /**
   * The id of the "Start typing to search" hint, which describes the empty search field. Set by
   * `Search`; a replaced `SearchStatusMessage` puts it on its hint text.
   */
  hintId?: string;
} & Pick<SearchProps, 'disabled' | 'inputProps' | 'placeholder'> &
  Required<Pick<SearchProps, 'exitSearchOnInputBlur' | 'directMessagingChannelType'>>;

export const SearchContext = createContext<SearchContextValue | undefined>(undefined);

/** Provides the search state to the components rendered inside `Search`. */
export const SearchContextProvider = ({
  children,
  value,
}: PropsWithChildren<{
  value: SearchContextValue;
}>) => (
  <SearchContext.Provider value={value as unknown as SearchContextValue}>
    {children}
  </SearchContext.Provider>
);

export const useSearchContext = () =>
  requireContext(useContext(SearchContext), 'useSearchContext', 'SearchContextProvider');
