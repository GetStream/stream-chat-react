import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { isHostBuildStale } from './host.ts';

const makeDirs = () => {
  const root = mkdtempSync(join(tmpdir(), 'perf-host-'));
  const distDir = join(root, 'dist');
  const outDir = join(root, 'host-out');
  mkdirSync(join(distDir, 'es'), { recursive: true });
  mkdirSync(outDir);
  const entry = join(distDir, 'es', 'index.mjs');
  writeFileSync(entry, '');
  return { distDir, entry, outDir };
};

const setTime = (path: string, seconds: number) => utimesSync(path, seconds, seconds);

test('a missing host build is stale', () => {
  const { distDir, outDir } = makeDirs();
  assert.equal(isHostBuildStale(join(outDir, 'missing'), distDir), true);
});

test('a host build older than the SDK build is stale', () => {
  const { distDir, entry, outDir } = makeDirs();
  setTime(outDir, 1_000);
  setTime(entry, 2_000);
  assert.equal(isHostBuildStale(outDir, distDir), true);
});

test('a host build newer than the SDK build is reused', () => {
  const { distDir, entry, outDir } = makeDirs();
  setTime(entry, 1_000);
  setTime(outDir, 2_000);
  assert.equal(isHostBuildStale(outDir, distDir), false);
});
