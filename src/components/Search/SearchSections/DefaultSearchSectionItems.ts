import {
  SearchSectionChannelItem,
  SearchSectionMessageItem,
  SearchSectionUserItem,
} from './items';
import type { SearchResultItemComponents } from '../SearchResults/SearchResultItem';

/** The sections view's built-in rows, by search source type. */
export const DefaultSearchSectionItems: SearchResultItemComponents = {
  channels: SearchSectionChannelItem,
  messages: SearchSectionMessageItem,
  users: SearchSectionUserItem,
};
