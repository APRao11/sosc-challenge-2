'use strict';

// Checks the sample READMEs in test-readmes.md against the simple word rules,
// so the table in that file stays honest.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { checkWithRules } = require('../lib/checker');

const md = fs.readFileSync(path.join(__dirname, '..', 'test-readmes.md'), 'utf8');

function parseTable() {
  const rows = [];
  for (const line of md.split(/\r?\n/)) {
    const m = line.match(/^\|\s*(\d+)\s*\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|\s*$/);
    if (!m) continue;
    const cells = m.slice(3).map(function (c) { return c.trim().toLowerCase(); });
    const statuses = cells.map(function (c) {
      if (c.startsWith('found')) return 'found';
      if (c.startsWith('unclear')) return 'unclear';
      if (c.startsWith('missing')) return 'missing';
      throw new Error('Unknown status in test-readmes.md table: ' + c);
    });
    rows.push({ n: Number(m[1]), name: m[2].trim(), statuses });
  }
  return rows;
}

function parseSamples() {
  const samples = {};
  const blocks = md.split(/^## (\d+)\. /m);
  for (let i = 1; i < blocks.length; i += 2) {
    const n = Number(blocks[i]);
    const body = blocks[i + 1];
    const fence = body.match(/^(`{3,})markdown\s*\n([\s\S]*?)\n\1\s*$/m);
    if (!fence) throw new Error('No README block found for sample ' + n);
    samples[n] = fence[2];
  }
  return samples;
}

test('test-readmes.md table matches the rule checker for every sample', () => {
  const rows = parseTable();
  const samples = parseSamples();
  assert.equal(rows.length, 10);
  for (const row of rows) {
    assert.ok(samples[row.n] !== undefined, 'missing sample block ' + row.n);
    const res = checkWithRules([{ kind: 'readme', name: 'README.md', content: samples[row.n] }]);
    assert.deepEqual(res.map(function (r) { return r.status; }), row.statuses, 'sample ' + row.n + ' (' + row.name + ')');
  }
});

test('sample 5 (separate-file hints) gets the LICENSE file tip when no LICENSE file exists', () => {
  const { buildReport } = require('../lib/report');
  const samples = parseSamples();
  const docs = [{ kind: 'readme', name: 'README.md', content: samples[5] }];
  const report = buildReport({
    repo: { fullName: 'example/csv-helper', url: 'https://github.com/example/csv-helper' },
    docs,
    issues: [],
    rules: checkWithRules(docs),
    ai: null,
    aiStatus: 'disabled',
  });
  const byId = Object.fromEntries(report.sections.map(function (s) { return [s.id, s]; }));
  assert.equal(byId.license.status, 'missing');
  assert.match(byId.license.fileTip, /LICENSE file/);
  assert.equal(byId.contribute.status, 'unclear');
  assert.match(byId.contribute.fileTip, /CONTRIBUTING\.md/);
  assert.equal(byId.install.fileTip, '');
});
