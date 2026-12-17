import type { SearchSource } from 'stream-chat';

import { useTranslationContext } from '../../../context';
import { asDynamicKey } from '../../../i18n/utils';

/**
 * The label of a search source: bundled copy for the built-in sources; a custom source's translation
 * under `search-results-header-filter-source-button-label--<type>`, else its type.
 */
export const useSearchSourceLabel = (type: SearchSource['type']) => {
  const { t } = useTranslationContext();
  switch (type) {
    case 'channels':
      return t('search.resultsHeader.filterSource.channels', 'channels');
    case 'messages':
      return t('search.resultsHeader.filterSource.messages', 'messages');
    case 'users':
      return t('search.resultsHeader.filterSource.users', 'users');
    default:
      return t(
        asDynamicKey(`search-results-header-filter-source-button-label--${type}`),
        type,
      );
  }
};
