'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { verifyQuote, cleanQuote } = require('../lib/verify');

const docs = [
  {
    kind: 'readme',
    name: 'README.md',
    content: '# Demo\n\n## Setup\nRun `npm install` to begin.\n\n**Contributing:** Pull requests are welcome.\n\n## License\nMIT\n',
  },
  {
    kind: 'contributing',
    name: 'CONTRIBUTING.md',
    content: 'Fork the repo and open a pull request.\n',
  },
  {
    kind: 'license',
    name: 'LICENSE',
    content: 'MIT License\n\nCopyright (c) 2026 Someone\n',
  },
];

test('accepts exact lines and normalizes case and whitespace', () => {
  const a = verifyQuote(docs, 'Run `npm install` to begin.');
  assert.equal(a.name, 'README.md');
  assert.equal(a.kind, 'readme');

  const b = verifyQuote(docs, '  run   `NPM INSTALL`   TO BEGIN.  ');
  assert.equal(b.name, 'README.md');
});

test('accepts quotes copied without markdown decoration or heading marks', () => {
  assert.equal(verifyQuote(docs, 'Run npm install to begin.').name, 'README.md');
  assert.equal(verifyQuote(docs, '## Setup').name, 'README.md');
  assert.equal(verifyQuote(docs, 'Setup').name, 'README.md');
  assert.equal(verifyQuote(docs, 'Contributing: Pull requests are welcome.').name, 'README.md');
  assert.equal(verifyQuote(docs, 'Setup Run npm install to begin.').name, 'README.md');
});

test('finds quotes from CONTRIBUTING and LICENSE files and reports the right source', () => {
  const c = verifyQuote(docs, 'Fork the repo and open a pull request.');
  assert.equal(c.name, 'CONTRIBUTING.md');
  assert.equal(c.kind, 'contributing');
  const l = verifyQuote(docs, 'MIT License');
  assert.equal(l.name, 'LICENSE');
});

test('rejects lines that are not in any file', () => {
  assert.equal(verifyQuote(docs, 'We welcome all contributors with open arms.'), null);
  assert.equal(verifyQuote(docs, 'A simple calculator app for learning Git.'), null);
  assert.equal(verifyQuote(docs, 'npm start'), null);
  assert.equal(verifyQuote(docs, ''), null);
  assert.equal(verifyQuote(docs, '   '), null);
  assert.equal(verifyQuote([], 'Setup'), null);
  assert.equal(verifyQuote(null, 'Setup'), null);
});

test('strips wrapping quotes and trailing ellipsis before matching', () => {
  assert.equal(verifyQuote(docs, '"## Setup"').name, 'README.md');
  assert.equal(verifyQuote(docs, '“Run `npm install` to begin.…”').name, 'README.md');
  assert.equal(cleanQuote('  "hello   world"  '), 'hello world');
  assert.equal(cleanQuote('a “quoted” word'), 'a “quoted” word');
});

test('short quotes only match a whole line', () => {
  const r = verifyQuote(docs, 'MIT');
  assert.ok(r);
  assert.equal(r.name, 'README.md'); // there is a line that is just "MIT"
  assert.equal(verifyQuote(docs, 'the'), null);
  assert.equal(verifyQuote(docs, 'a'), null);
  assert.equal(verifyQuote([{ kind: 'license', name: 'LICENSE', content: 'MIT' }], 'MIT').name, 'LICENSE');
});

test('image/badge markdown in a quote still matches the real line', () => {
  const withBadge = [{ kind: 'readme', name: 'README.md', content: '![build](https://img.shields.io/badge/build-passing-green)\n' }];
  assert.ok(verifyQuote(withBadge, 'build'));
});
