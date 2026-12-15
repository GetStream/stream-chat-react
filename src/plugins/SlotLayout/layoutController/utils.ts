import { DEFAULT_SLOT_HISTORY_LIMIT } from './constants';

export const resolveSlotHistoryLimit = (limit?: number) => {
  if (typeof limit !== 'number' || Number.isNaN(limit) || limit < 0) {
    return DEFAULT_SLOT_HISTORY_LIMIT;
  }

  const resolvedLimit = Math.floor(limit);
  return resolvedLimit;
};

export const trimSlotHistory = <T>(entries: T[], limit = DEFAULT_SLOT_HISTORY_LIMIT) => {
  const newestEntries = entries.slice(Math.max(0, entries.length - limit));
  return newestEntries;
};
