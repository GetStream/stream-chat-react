import assert from 'node:assert/strict';
import { test } from 'node:test';

import { compare, parseCsv } from './compare.ts';

const HEADER =
  'scenario,build,channel_type,list,column,driver,metric,median,unit,notes,unstable,recorded_at';
const day = 86_400_000;
const now = Date.parse('2026-10-22T06:00:00Z');
const at = (msAgo: number) => new Date(now - msAgo).toISOString();
const row = (median: number, msAgo: number, list = 'virtualized', unstable = false) =>
  `ml-01,prod,messaging,${list},chrome-desktop,cdp-gesture,M-FRAMES,${median},%,"partial 1%, x",${unstable},${at(msAgo)}`;

test('parses quoted cells with commas', () => {
  const [r] = parseCsv(`${HEADER}\n${row(1, 0)}\n`);
  assert.equal(r.notes, 'partial 1%, x');
  assert.equal(r.median, '1');
});

test('alerts when a row is more than 15 % above its 7-day median', () => {
  const csv = [
    HEADER,
    row(10, 3 * day),
    row(10.5, 2 * day),
    row(9.5, day),
    row(12.5, 3_600_000),
  ];
  const { alerts, compared } = compare(parseCsv(`${csv.join('\n')}\n`), { now });
  assert.equal(compared.length, 1);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].baseline, 10);
});

test('does not alert on a rise from a zero median that stays within the noise floor', () => {
  const csv = [
    HEADER,
    row(0, 3 * day),
    row(0, 2 * day),
    row(0.2, day),
    row(0.3, 3_600_000),
  ];
  const { alerts, compared } = compare(parseCsv(`${csv.join('\n')}\n`), { now });
  assert.equal(compared.length, 1);
  assert.deepEqual(alerts, []);
});

test('does not alert on a relative rise smaller than the noise floor', () => {
  const csv = [
    HEADER,
    row(2, 3 * day),
    row(2, 2 * day),
    row(2.1, day),
    row(2.4, 3_600_000),
  ];
  const { alerts } = compare(parseCsv(`${csv.join('\n')}\n`), { now });
  assert.deepEqual(alerts, []);
});

test('does not compare a latest row flagged unstable', () => {
  const csv = [
    HEADER,
    row(10, 3 * day),
    row(10, 2 * day),
    row(20, 3_600_000, 'virtualized', true),
  ];
  const { alerts, compared } = compare(parseCsv(`${csv.join('\n')}\n`), { now });
  assert.equal(compared.length, 0);
  assert.deepEqual(alerts, []);
});

test('two unchanged nights raise nothing, and no history means no comparison', () => {
  const csv = [
    HEADER,
    row(2, 2 * day),
    row(2.05, day),
    row(2.1, 3_600_000),
    row(9, 3_600_000, 'standard'),
  ];
  const { alerts, compared } = compare(parseCsv(`${csv.join('\n')}\n`), { now });
  assert.deepEqual(alerts, []);
  assert.equal(compared.length, 1);
});

test('history older than 7 days does not count', () => {
  const csv = [HEADER, row(1, 9 * day), row(5, 3_600_000)];
  assert.equal(compare(parseCsv(`${csv.join('\n')}\n`), { now }).compared.length, 0);
});
