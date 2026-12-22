import { DEFAULT_SLOT_HISTORY_LIMIT } from '../layoutController/constants';
import { resolveSlotHistoryLimit, trimSlotHistory } from '../layoutController/utils';

describe('resolveSlotHistoryLimit', () => {
  it.each([undefined, Number.NaN, null, '5', -1, -Infinity])(
    'uses the default for %s',
    (limit) => {
      expect(resolveSlotHistoryLimit(limit as number | undefined)).toBe(
        DEFAULT_SLOT_HISTORY_LIMIT,
      );
    },
  );

  it.each([
    [0, 0],
    [0.5, 0],
    [2.7, 2],
    [80, 80],
    [Infinity, Infinity],
  ])('turns %s into %s', (limit, resolvedLimit) => {
    expect(resolveSlotHistoryLimit(limit)).toBe(resolvedLimit);
  });
});

describe('trimSlotHistory', () => {
  const entries = Array.from({ length: 60 }, (_, index) => index);

  it('keeps the newest 50 entries by default', () => {
    expect(trimSlotHistory(entries)).toEqual(entries.slice(10));
  });

  it('keeps the newest entries up to the limit', () => {
    expect(trimSlotHistory(entries, 3)).toEqual([57, 58, 59]);
  });

  it('keeps every entry when the list is within the limit', () => {
    expect(trimSlotHistory(entries, 60)).toEqual(entries);
    expect(trimSlotHistory(entries, Infinity)).toEqual(entries);
  });

  it('keeps no entries for a limit of 0', () => {
    expect(trimSlotHistory(entries, 0)).toEqual([]);
  });
});
