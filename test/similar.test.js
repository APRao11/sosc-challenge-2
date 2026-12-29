'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { pickIssuesByNumber, getGoodFirstIssues, isBugReport } = require('../lib/similar');

const issues = [
  { number: 1, title: 'npm install fails on Windows', state: 'open', url: 'https://github.com/a/b/issues/1', comments: 4, labels: ['bug', 'good first issue'], body: 'When I run npm install I get an error' },
  { number: 2, title: 'Add docs about the license', state: 'closed', url: 'https://github.com/a/b/issues/2', comments: 1, labels: [], body: 'Which license is this under?' },
  { number: 3, title: 'Unrelated feature request', state: 'open', url: 'https://github.com/a/b/issues/3', comments: 0, labels: ['enhancement'], body: 'Please add dark mode' },
  { number: 4, title: 'How do I start contributing?', state: 'open', url: 'https://github.com/a/b/issues/4', comments: 2, labels: ['question'], body: 'I am new and want to help' },
  { number: 5, title: 'Good First Issue: fix typo', state: 'closed', url: 'https://github.com/a/b/issues/5', comments: 0, labels: ['Good First Issue'], body: '' },
];

test('pickIssuesByNumber keeps the AI order, drops unknown numbers and duplicates', () => {
  const res = pickIssuesByNumber(issues, [4, 999, 4, 2], 3);
  assert.deepEqual(res.map(i => i.number), [4, 2]);
  assert.deepEqual(res[0], {
    number: 4,
    title: 'How do I start contributing?',
    url: 'https://github.com/a/b/issues/4',
    state: 'open',
    comments: 2,
  });
});

test('pickIssuesByNumber respects the limit and handles bad input', () => {
  assert.deepEqual(pickIssuesByNumber(issues, [1, 2, 3, 4], 2).map(i => i.number), [2, 3]);
  assert.deepEqual(pickIssuesByNumber(issues, [3], 0), []);
  assert.deepEqual(pickIssuesByNumber(issues, [], 3), []);
  assert.deepEqual(pickIssuesByNumber(null, [1], 3), []);
  assert.deepEqual(pickIssuesByNumber(issues, null, 3), []);
  assert.deepEqual(pickIssuesByNumber(issues, ['1', 2.5, null], 3), []);
});

test('pickIssuesByNumber drops bug reports chosen by the AI', () => {
  const withBugWords = [
    { number: 10, title: 'Install fails on Windows', state: 'open', url: 'u10', comments: 0, labels: [], body: 'npm install fails with an error' },
    { number: 11, title: 'How do I run this?', state: 'open', url: 'u11', comments: 0, labels: ['question'], body: 'I am not sure how to start the app.' },
    { number: 12, title: 'App crashes on start', state: 'open', url: 'u12', comments: 0, labels: ['help wanted'], body: 'It is not working for me.' },
  ];
  assert.equal(isBugReport(issues[0]), true);
  assert.equal(isBugReport(withBugWords[0]), true);
  assert.equal(isBugReport(withBugWords[2]), true);
  assert.equal(isBugReport(withBugWords[1]), false);
  assert.deepEqual(pickIssuesByNumber(issues, [1, 4], 3).map(i => i.number), [4]);
  assert.deepEqual(pickIssuesByNumber(withBugWords, [10, 11, 12], 3).map(i => i.number), [11]);

  const reproIssues = [
    { number: 20, title: 'Something odd happens', state: 'open', url: 'u20', comments: 0, labels: [], body: 'Steps to reproduce: run npm start' },
    { number: 21, title: 'Odd behaviour after update', state: 'open', url: 'u21', comments: 0, labels: [], body: 'This reproduces this issue every time.' },
    { number: 22, title: 'How do I configure the app?', state: 'open', url: 'u22', comments: 0, labels: [], body: 'Where do I set the port?' },
  ];
  assert.equal(isBugReport(reproIssues[0]), true);
  assert.equal(isBugReport(reproIssues[1]), true);
  assert.equal(isBugReport(reproIssues[2]), false);
  assert.deepEqual(pickIssuesByNumber(reproIssues, [20, 21, 22], 3).map(i => i.number), [22]);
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
