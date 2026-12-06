import assert from 'node:assert/strict';
import test from 'node:test';
import { exportLibrary, mergeEntries, parseImport, pickEntry, searchEntries } from '../dist/vocab.js';

const entry = (word, definition, status = 'new') => ({ word, definition, status });
const fresh = { ...entry('still', '仍然'), id: 'fresh' };
const missed = { ...entry('serene', '宁静的', 'forgotten'), id: 'missed' };
const remembered = { ...entry('quiet', '安静的', 'remembered'), id: 'remembered' };
const entries = [fresh, missed, remembered];

test('search matches part of a word or definition and restores all entries when cleared', () => {
  assert.deepEqual(searchEntries(entries, '  REN '), [missed]);
  assert.deepEqual(searchEntries(entries, '静的'), [missed, remembered]);
  assert.deepEqual(searchEntries(entries, 'missing'), []);
  assert.deepEqual(searchEntries(entries, '  '), entries);
});

test('review draws a weighted category independent of its size', () => {
  const manyRemembered = Array.from({ length: 100 }, () => remembered);
  assert.equal(pickEntry([fresh, missed, ...manyRemembered], null, () => 0.54), fresh);
  assert.equal(pickEntry(entries, null, () => 0.55), missed);
  assert.equal(pickEntry(entries, null, () => 0.89), missed);
  assert.equal(pickEntry(entries, null, () => 0.90), remembered);
  const anotherFresh = { ...entry('light', '光'), id: 'another-fresh' };
  const draws = [0, 0.7];
  assert.equal(pickEntry([...entries, anotherFresh], null, () => draws.shift()), anotherFresh);
});

test('review excludes the previous entry and reallocates empty categories', () => {
  assert.equal(pickEntry(entries, fresh.id, () => 0.77), missed);
  assert.equal(pickEntry(entries, fresh.id, () => 0.78), remembered);
  assert.equal(pickEntry([fresh], fresh.id, () => 0), fresh);
  assert.equal(pickEntry([], fresh.id, () => 0), null);
});

test('import preserves local duplicates and restores different definitions and review states', () => {
  const imported = parseImport(exportLibrary([
    { ...missed, status: 'remembered' },
    entry('serene', '平静的', 'remembered'),
    entry('serene', '平静的', 'remembered'),
  ]));
  const { entries: merged, added, skipped } = mergeEntries([missed], imported, () => 'created');
  assert.deepEqual(merged, [missed, { ...entry('serene', '平静的', 'remembered'), id: 'created' }]);
  assert.deepEqual({ added, skipped }, { added: 1, skipped: 2 });
  assert.equal(mergeEntries(merged, imported).added, 0);
});

test('import defaults missing status to new and rejects invalid backups as a whole', () => {
  const backup = (entries) => JSON.stringify({ version: 1, entries });
  assert.deepEqual(parseImport(backup([{ word: 'still', definition: '仍然' }])), [entry('still', '仍然')]);
  assert.throws(() => parseImport(backup([fresh, { word: ' ', definition: '空' }])), /第 2 个/);
  assert.throws(() => parseImport(backup([entry('bad', '错误', 'constructor')])), /第 1 个/);
  assert.throws(() => parseImport('{}'), /文件格式/);
});
