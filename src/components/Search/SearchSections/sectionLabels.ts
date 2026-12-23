import type { SearchSource } from 'stream-chat';

import { asDynamicKey } from '../../../i18n/utils';
import type { StreamTFunction } from '../../../i18n/types';

/**
 * A section's title, which starts a line: "People", "Channels", "Messages". A custom source's title
 * is the translation of `search.sections.title.<type>`, else its `type`.
 */
export const getSearchSectionTitle = (t: StreamTFunction, type: SearchSource['type']) => {
  switch (type) {
    case 'users':
      return t('search.sections.title.users', 'People');
    case 'channels':
      return t('search.sections.title.channels', 'Channels');
    case 'messages':
      return t('search.sections.title.messages', 'Messages');
    default:
      return t(asDynamicKey(`search.sections.title.${type}`), type);
  }
};

/**
 * A section's name inside a sentence ("Couldn't load messages"): "people", "channels", "messages".
 * A custom source's name is the translation of `search.sections.name.<type>`, else its `type`.
 */
export const getSearchSectionName = (t: StreamTFunction, type: SearchSource['type']) => {
  switch (type) {
    case 'users':
      return t('search.sections.name.users', 'people');
    case 'channels':
      return t('search.sections.name.channels', 'channels');
    case 'messages':
      return t('search.sections.name.messages', 'messages');
    default:
      return t(asDynamicKey(`search.sections.name.${type}`), type);
  }
};
