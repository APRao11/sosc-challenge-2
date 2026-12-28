'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { findSimilarIssues, getGoodFirstIssues } = require('../lib/similar');

const issues = [
  { number: 1, title: 'npm install fails on Windows', state: 'open', url: 'https://github.com/a/b/issues/1', comments: 4, labels: ['bug', 'good first issue'], body: 'When I run npm install I get an error', updatedAt: '2026-01-02' },
  { number: 2, title: 'Add docs about the license', state: 'closed', url: 'https://github.com/a/b/issues/2', comments: 1, labels: [], body: 'Which license is this under?', updatedAt: '2026-01-03' },
  { number: 3, title: 'Unrelated feature request', state: 'open', url: 'https://github.com/a/b/issues/3', comments: 0, labels: ['enhancement'], body: 'Please add dark mode', updatedAt: '2026-01-04' },
  { number: 4, title: 'How do I start contributing?', state: 'open', url: 'https://github.com/a/b/issues/4', comments: 2, labels: ['question'], body: 'I am new and want to help', updatedAt: '2026-01-01' },
  { number: 5, title: 'Good First Issue: fix typo', state: 'closed', url: 'https://github.com/a/b/issues/5', comments: 0, labels: ['Good First Issue'], body: '', updatedAt: '2026-01-05' },
  { number: 6, title: 'Cannot start the app', state: 'open', url: 'https://github.com/a/b/issues/6', comments: 0, labels: [], body: 'It crashes when I run it', updatedAt: '2026-01-06' },
];

test('findSimilarIssues matches install questions', () => {
  const res = findSimilarIssues(issues, 'install');
  assert.deepEqual(res.map(i => i.number), [1]);
  assert.deepEqual(res[0], {
    number: 1,
    title: 'npm install fails on Windows',
    url: 'https://github.com/a/b/issues/1',
    state: 'open',
    comments: 4,
  });
});

test('findSimilarIssues matches license, contribute, run and help questions', () => {
  assert.ok(findSimilarIssues(issues, 'license').some(i => i.number === 2));
  const c = findSimilarIssues(issues, 'contribute').map(i => i.number);
  assert.ok(c.includes(4));
  assert.ok(c.includes(1)); // labeled good first issue
  assert.ok(c.includes(5)); // labeled good first issue too
  assert.deepEqual(c.sort(), [1, 4, 5]);
  const run = findSimilarIssues(issues, 'run').map(i => i.number);
  assert.ok(run.includes(6));
  assert.ok(run.includes(1)); // body mentions "npm install I get an error"
  const help = findSimilarIssues(issues, 'help').map(i => i.number);
  assert.ok(help.includes(4)); // "How do I ..." / question label
});

test('findSimilarIssues returns nothing when no issue matches', () => {
  assert.deepEqual(findSimilarIssues(issues, 'about'), []);
  assert.deepEqual(findSimilarIssues(issues, 'nope'), []);
  assert.deepEqual(findSimilarIssues([], 'install'), []);
  assert.deepEqual(findSimilarIssues(null, 'install'), []);
});

test('findSimilarIssues respects the limit and sorts by score', () => {
  const one = findSimilarIssues(issues, 'run', 1);
  assert.equal(one.length, 1);
  assert.equal(one[0].number, 6); // title match beats body-only match
});

test('getGoodFirstIssues returns open issues labeled good first issue', () => {
  const res = getGoodFirstIssues(issues);
  assert.deepEqual(res.map(i => i.number), [1]);
  const more = getGoodFirstIssues(issues.concat([
    { number: 7, title: 'Add tests', state: 'open', url: 'u7', comments: 1, labels: ['good-first-issue'] },
  ]));
  assert.deepEqual(more.map(i => i.number), [1, 7]);
  assert.equal(getGoodFirstIssues(issues, 1).length, 1);
  assert.deepEqual(getGoodFirstIssues(null), []);
});
