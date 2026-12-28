'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildReport } = require('../lib/report');
const { checkWithRules } = require('../lib/checker');
const { SECTIONS } = require('../lib/sections');

function docsOf({ readme, contributing, license }) {
  const docs = [];
  if (readme != null) docs.push({ kind: 'readme', name: 'README.md', content: readme });
  if (contributing != null) docs.push({ kind: 'contributing', name: 'CONTRIBUTING.md', content: contributing });
  if (license != null) docs.push({ kind: 'license', name: 'LICENSE', content: license });
  return docs;
}

const README = `# TinyCalc

A small calculator app for learning Git.

## Setup
npm install

## Usage
npm start
`;

function aiSections(overrides) {
  const base = {
    about: { status: 'found', quote: 'A small calculator app for learning Git.', source: 'README.md', note: 'It describes the app.', question: '' },
    install: { status: 'found', quote: 'npm install', source: 'README.md', note: 'It gives the install command.', question: '' },
    run: { status: 'found', quote: 'npm start', source: 'README.md', note: 'It says how to start.', question: '' },
    contribute: { status: 'missing', quote: '', source: '', note: 'No contributing steps.', question: 'How can I help?' },
    help: { status: 'missing', quote: '', source: '', note: 'No help info.', question: 'Where can I ask?' },
    license: { status: 'missing', quote: '', source: '', note: 'No license.', question: 'What license is this?' },
  };
  const merged = Object.assign({}, base, overrides || {});
  return SECTIONS.map(function (s) { return Object.assign({ id: s.id }, merged[s.id]); });
}

function build(overrides) {
  const input = Object.assign({ readme: README }, (overrides && overrides.docs) || {});
  const opts = overrides || {};
  const docs = docsOf(input);
  return buildReport({
    repo: { fullName: 'acme/tinycalc' },
    docs: docs,
    issues: opts.issues || [],
    rules: checkWithRules(docs),
    ai: opts.ai === undefined
      ? { summary: 'TinyCalc is a small calculator.', sections: aiSections(opts.aiOverrides), similarIssues: opts.similarIssues || {} }
      : opts.ai,
    aiStatus: opts.aiStatus || (opts.ai === null ? 'failed' : 'ok'),
    model: 'gemini-3.5-flash-lite',
  });
}

test('AI report: verified quotes are kept and sources come from the files', () => {
  const report = build();
  assert.equal(report.mode, 'ai');
  assert.equal(report.aiStatus, 'ok');
  assert.equal(report.summary, 'TinyCalc is a small calculator.');
  assert.deepEqual(report.counts, { found: 3, unclear: 0, missing: 3 });
  const byId = Object.fromEntries(report.sections.map(s => [s.id, s]));
  assert.equal(byId.about.status, 'found');
  assert.equal(byId.about.quote, 'A small calculator app for learning Git.');
  assert.equal(byId.about.source, 'README.md');
  assert.equal(byId.about.question, '');
  assert.equal(byId.about.usedAI, true);
  assert.equal(byId.about.aiQuoteRejected, false);
  assert.equal(byId.contribute.status, 'missing');
  assert.equal(byId.contribute.question, 'How can I help?');
  assert.match(byId.contribute.fileTip, /CONTRIBUTING\.md/); // no CONTRIBUTING.md in the repo
  assert.match(byId.contribute.question, /How can I help/);
});

test('fileTip appears for contribute/license only when the separate file is absent and section is not found', () => {
  const report = build({ aiOverrides: { contribute: { status: 'unclear', quote: 'A small calculator app for learning Git.', source: 'README.md', note: 'Only mentions the app.', question: 'Is there a contributing guide?' } } });
  const byId = Object.fromEntries(report.sections.map(s => [s.id, s]));
  assert.equal(byId.contribute.status, 'unclear');
  assert.equal(byId.contribute.quote, 'A small calculator app for learning Git.');
  assert.match(byId.contribute.fileTip, /CONTRIBUTING\.md/);
  assert.match(byId.license.fileTip, /LICENSE file/);
  assert.equal(byId.about.fileTip, '');
  assert.equal(byId.install.fileTip, '');

  const withFiles = build({
    docs: { readme: README, contributing: '# Contributing\n\nOpen a pull request.\n', license: 'MIT License\n' },
    aiOverrides: { contribute: { status: 'missing', quote: '', source: '', note: 'x', question: 'q' }, license: { status: 'missing', quote: '', source: '', note: 'x', question: 'q' } },
  });
  for (const s of withFiles.sections) assert.equal(s.fileTip, '', s.id);
});

test('a made-up quote is rejected and the rule result is used for that section only', () => {
  const report = build({
    aiOverrides: {
      contribute: { status: 'found', quote: 'We love contributions! Open a PR anytime.', source: 'README.md', note: 'Welcomes help.', question: '' },
    },
  });
  const byId = Object.fromEntries(report.sections.map(s => [s.id, s]));
  assert.equal(byId.contribute.status, 'missing'); // rules say missing
  assert.equal(byId.contribute.quote, '');
  assert.equal(byId.contribute.aiQuoteRejected, true);
  assert.equal(byId.contribute.usedAI, false);
  assert.equal(byId.contribute.question.length > 0, true);
  // Other sections are untouched.
  assert.equal(byId.about.status, 'found');
  assert.equal(byId.about.usedAI, true);
  assert.equal(byId.install.usedAI, true);
});

test('a quote that exists in another file is accepted with the real file name', () => {
  const report = build({
    docs: { readme: README, license: 'MIT License\n\nCopyright (c) 2026 Someone\n' },
    aiOverrides: {
      license: { status: 'found', quote: 'MIT License', source: 'README.md', note: 'MIT.', question: '' },
    },
  });
  const license = report.sections.find(s => s.id === 'license');
  assert.equal(license.status, 'found');
  assert.equal(license.source, 'LICENSE');
  assert.equal(license.quote, 'MIT License');
  assert.equal(license.usedAI, true);
  assert.equal(license.aiQuoteRejected, false);
});

test('AI found/unclear without any quote falls back to rules and is flagged', () => {
  const report = build({
    aiOverrides: {
      install: { status: 'unclear', quote: '', source: '', note: 'Not clear.', question: 'How do I install?' },
    },
  });
  const install = report.sections.find(s => s.id === 'install');
  assert.equal(install.status, 'found'); // rules find "## Setup" + "npm install"
  assert.equal(install.aiQuoteRejected, true);
  assert.equal(install.usedAI, false);
});

test('missing verdict from AI drops any quote and uses AI note/question', () => {
  const report = build({
    aiOverrides: {
      license: { status: 'missing', quote: 'MIT License', source: 'README.md', note: 'No license applies.', question: 'What license is this?' },
    },
  });
  const license = report.sections.find(s => s.id === 'license');
  assert.equal(license.status, 'missing');
  assert.equal(license.quote, '');
  assert.equal(license.source, '');
  assert.equal(license.note, 'No license applies.');
  assert.equal(license.usedAI, true);
});

test('unclear verdict keeps a verified quote and asks the AI question or the default', () => {
  const withQ = build({
    aiOverrides: {
      help: { status: 'unclear', quote: 'A small calculator app for learning Git.', source: 'README.md', note: 'No clear place to ask.', question: 'Where should I ask questions?' },
    },
  });
  const help = withQ.sections.find(s => s.id === 'help');
  assert.equal(help.status, 'unclear');
  assert.equal(help.question, 'Where should I ask questions?');
  assert.equal(help.quote, 'A small calculator app for learning Git.');

  const withoutQ = build({
    aiOverrides: {
      help: { status: 'unclear', quote: 'A small calculator app for learning Git.', source: 'README.md', note: 'No clear place to ask.', question: '' },
    },
  });
  const help2 = withoutQ.sections.find(s => s.id === 'help');
  assert.equal(help2.question, SECTIONS.find(s => s.id === 'help').question);
});

test('failed/disabled AI uses rules only and has no summary', () => {
  const report = build({ ai: null, aiStatus: 'failed' });
  assert.equal(report.mode, 'rules');
  assert.equal(report.summary, '');
  assert.deepEqual(report.counts, { found: 3, unclear: 0, missing: 3 });
  for (const s of report.sections) {
    assert.equal(s.usedAI, false);
    assert.equal(s.aiQuoteRejected, false);
  }
});

test('similar issues come only from AI picks and only if they are real issues', () => {
  const issues = [
    { number: 7, title: 'How do I run the app?', state: 'open', url: 'https://github.com/acme/tinycalc/issues/7', comments: 1, labels: [], body: 'I cannot start it' },
    { number: 8, title: 'Add contributing guide', state: 'open', url: 'https://github.com/acme/tinycalc/issues/8', comments: 0, labels: ['good first issue'], body: 'We need a CONTRIBUTING.md' },
    { number: 9, title: 'Unrelated thing', state: 'open', url: 'https://github.com/acme/tinycalc/issues/9', comments: 0, labels: [], body: 'Something else' },
  ];
  const report = build({
    issues,
    similarIssues: {
      about: [9], // section is found, so ignored
      run: [9], // section is found, so ignored
      contribute: [8, 999, 8, 7], // 999 is not a real issue; duplicate 8 ignored
      help: [77], // only an invented issue number → empty
      license: [],
    },
  });
  assert.equal(report.similarChecked, true);
  const byId = Object.fromEntries(report.sections.map(s => [s.id, s]));
  assert.equal(byId.about.similarChecked, true);
  assert.deepEqual(byId.about.similar, []);
  assert.deepEqual(byId.run.similar, []);
  assert.deepEqual(byId.contribute.similar.map(i => i.number), [8, 7]);
  assert.equal(byId.contribute.similar[0].title, 'Add contributing guide');
  assert.equal(byId.contribute.similarChecked, true);
  assert.deepEqual(byId.help.similar, []);
  assert.equal(byId.help.similarChecked, true);
  assert.deepEqual(report.goodFirstIssues.map(i => i.number), [8]);
});

test('similar issues are not shown when AI is off or its section answer was rejected', () => {
  const issues = [
    { number: 8, title: 'Add contributing guide', state: 'open', url: 'https://github.com/acme/tinycalc/issues/8', comments: 0, labels: [], body: '' },
  ];
  const rulesReport = build({ issues, ai: null, aiStatus: 'disabled' });
  assert.equal(rulesReport.similarChecked, false);
  for (const s of rulesReport.sections) {
    assert.deepEqual(s.similar, [], s.id);
    assert.equal(s.similarChecked, false, s.id);
  }

  const rejected = build({
    issues,
    similarIssues: { contribute: [8] },
    aiOverrides: { contribute: { status: 'unclear', quote: '', source: '', note: 'x', question: 'q' } },
  });
  const contribute = rejected.sections.find(s => s.id === 'contribute');
  assert.equal(contribute.aiQuoteRejected, true);
  assert.equal(contribute.similarChecked, false);
  assert.deepEqual(contribute.similar, []);
});

test('docs with separate files: sections still map to the right titles and order', () => {
  const report = build({ docs: { readme: README, contributing: '# Contributing\n\nOpen a pull request.\n', license: 'MIT License\n' } });
  assert.deepEqual(report.sections.map(s => s.id), ['about', 'install', 'run', 'contribute', 'help', 'license']);
  assert.deepEqual(report.sections.map(s => s.title), SECTIONS.map(s => s.title));
  assert.equal(report.sections.find(s => s.id === 'contribute').title, 'How to contribute');
});
