import assert from 'node:assert/strict';
import test from 'node:test';
import { meetsThreshold, summarizeCoverage } from './report.js';

test('includes never-loaded modules and merges Node and browser hits only once', () => {
  const files = [
    { file: 'src/loaded.js', statements: [{ id: 'a' }, { id: 'b' }] },
    { file: 'src/missing.js', statements: [{ id: 'c' }, { id: 'd' }] }
  ];
  const report = summarizeCoverage(files, [
    { source: 'node', hits: ['a'] },
    { source: 'browser', hits: ['a', 'b'] }
  ]);
  assert.equal(report.total, 4);
  assert.equal(report.covered, 2);
  assert.equal(report.files.find(file => file.file === 'src/missing.js').covered, 0);
  assert.equal(report.percent, 50);
  assert.equal(report.passed, false);
  assert.throws(() => summarizeCoverage(files, [{ source: 'browser', hits: ['unknown'] }]), /unknown/i);
  assert.throws(() => summarizeCoverage([...files, files[0]], []), /duplicate/i);
});

test('requires the exact 95 percent boundary without rounding up', () => {
  assert.equal(meetsThreshold(95, 100), true);
  assert.equal(meetsThreshold(94, 100), false);
  assert.equal(meetsThreshold(9499, 10000), false);
  assert.equal(meetsThreshold(8556839292003941, 9007199254740991), false);
  assert.throws(() => meetsThreshold(0, 0), /no statements/i);
});
