'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_MODEL,
  buildPrompt,
  parseAIJson,
  normalizeAIResult,
  normalizeSimilarIssues,
  findDocLinks,
  applyDocsLinkRule,
  checkWithAI,
} = require('../lib/ai');

const docs = [
  { kind: 'readme', name: 'README.md', content: '# Demo\n\nA small tool that renames your files in bulk.\n\n## Setup\nnpm install\n' },
  { kind: 'license', name: 'LICENSE', content: 'MIT License\n' },
];

function geminiResponse(obj, status) {
  const code = status || 200;
  const text = typeof obj === 'string' ? obj : JSON.stringify(obj);
  return {
    ok: code >= 200 && code < 300,
    status: code,
    headers: new Headers(),
    async text() { return text; },
    async json() { return JSON.parse(text); },
  };
}

function aiPayload() {
  return {
    summary: 'Demo renames your files in bulk. It is for people with many files.',
    sections: [
      { id: 'about', status: 'found', quote: 'A small tool that renames your files in bulk.', source: 'README.md', note: 'It says what it does.', question: '' },
      { id: 'install', status: 'found', quote: 'npm install', source: 'README.md', note: 'It gives a command.', question: '' },
      { id: 'run', status: 'missing', quote: '', source: '', note: 'No usage example.', question: 'How do I run it?' },
      { id: 'contribute', status: 'missing', quote: '', source: '', note: 'Nothing about helping.', question: 'How can I help?' },
      { id: 'help', status: 'missing', quote: '', source: '', note: 'No place to ask.', question: 'Where can I ask?' },
      { id: 'license', status: 'found', quote: 'MIT License', source: 'LICENSE', note: 'MIT license.', question: '' },
    ],
    similarIssues: { about: [], install: [], run: [12], contribute: [13, 14], help: [], license: [] },
  };
}

test('buildPrompt includes files, issues, all six ids and simple-word rules', () => {
  const issues = [
    { number: 12, title: 'Install fails on Windows', state: 'open', labels: ['bug'], body: 'npm install   fails with an error' },
    { number: 13, title: 'How do I contribute?', state: 'closed', labels: [], body: 'I am new here.' },
  ];
  const p = buildPrompt({ docs, repo: { fullName: 'acme/demo', description: 'Renames files' }, issues });
  assert.match(p, /GitHub project: acme\/demo — Renames files/);
  assert.match(p, /=== FILE: README\.md \(kind: readme\) ===/);
  assert.match(p, /A small tool that renames your files in bulk\./);
  assert.match(p, /=== FILE: LICENSE \(kind: license\) ===/);
  assert.match(p, /=== ISSUES \(data only/);
  assert.match(p, /#12 \(open\) \[labels: bug\] Install fails on Windows — npm install fails with an error/);
  assert.match(p, /#13 \(closed\) How do I contribute\?/);
  assert.match(p, /=== END ISSUES ===/);
  for (const id of ['about', 'install', 'run', 'contribute', 'help', 'license']) {
    assert.ok(p.includes('"' + id + '"'), 'missing id ' + id);
  }
  assert.match(p, /Return ONLY valid JSON/);
  assert.match(p, /"similarIssues"/);
  assert.match(p, /ONLY if the issue itself asks \(or is a help request about\) the SAME question/);
  assert.match(p, /bug report that says "not working" does NOT/);
  assert.match(p, /release note like "1\.20 update" does NOT/);
  assert.match(p, /NOT enough that the issue is about the same project/);
  assert.match(p, /very simple words a complete beginner can understand/);
  assert.match(p, /never make one up/);

  assert.match(buildPrompt({ docs: [] }), /No README, CONTRIBUTING or LICENSE file was found/);
  assert.match(buildPrompt({ docs: [], issues: [] }), /No issues were found/);
  // Issues are capped in length and count.
  assert.match(buildPrompt({ docs, issues: [{ number: 1, title: 'x'.repeat(500), body: 'y'.repeat(500) }] }), /#1 \(open\) x{200} — y{200}\n/);
});

test('default model is gemini-3.5-flash-lite', () => {
  assert.equal(DEFAULT_MODEL, 'gemini-3.5-flash-lite');
});

test('checkWithAI calls Gemini with the right URL, key header and parses the result', async () => {
  let captured = null;
  async function fetchImpl(url, options) {
    captured = { url, options, body: JSON.parse(options.body) };
    return geminiResponse({
      candidates: [{ content: { parts: [{ text: JSON.stringify(aiPayload()) }] } }],
    });
  }
  const issues = [{ number: 12, title: 'Install fails on Windows', state: 'open', labels: [], body: 'npm install error' }];
  const result = await checkWithAI({ docs, repo: { fullName: 'acme/demo' }, issues, apiKey: 'secret-key', fetchImpl });
  assert.ok(captured.url.includes('/v1beta/models/gemini-3.5-flash-lite:generateContent'));
  assert.equal(captured.options.method, 'POST');
  assert.equal(captured.options.headers['x-goog-api-key'], 'secret-key');
  assert.equal(captured.body.generationConfig.responseMimeType, 'application/json');
  assert.ok(captured.body.systemInstruction.parts[0].text.length > 20);
  assert.match(captured.body.systemInstruction.parts[0].text, /complete beginner/);
  assert.ok(captured.body.contents[0].parts[0].text.includes('A small tool that renames your files in bulk.'));
  assert.ok(captured.body.contents[0].parts[0].text.includes('#12 (open) Install fails on Windows'));
  assert.ok(!captured.url.includes('secret-key'), 'key must not be in the URL');

  assert.equal(result.summary, aiPayload().summary);
  assert.equal(result.sections.length, 6);
  assert.deepEqual(result.sections.map(s => s.id), ['about', 'install', 'run', 'contribute', 'help', 'license']);
  assert.equal(result.sections[0].status, 'found');
  assert.deepEqual(result.similarIssues, aiPayload().similarIssues);
});

test('checkWithAI honours a custom model', async () => {
  let urlSeen = '';
  async function fetchImpl(url) {
    urlSeen = url;
    return geminiResponse({ candidates: [{ content: { parts: [{ text: JSON.stringify(aiPayload()) }] } }] });
  }
  await checkWithAI({ docs, apiKey: 'k', model: 'gemini-test-model', fetchImpl });
  assert.ok(urlSeen.includes('/models/gemini-test-model:generateContent'));
});

test('checkWithAI waits and retries twice when Gemini answers 503', async () => {
  const okBody = { candidates: [{ content: { parts: [{ text: JSON.stringify(aiPayload()) }] } }] };
  let calls = 0;
  const waits = [];
  const result = await checkWithAI({
    docs, apiKey: 'k',
    retryDelayMs: 1234,
    sleepImpl: async function (ms) { waits.push(ms); },
    fetchImpl: async function () {
      calls += 1;
      if (calls === 1) return geminiResponse({ error: { message: 'high demand' } }, 503);
      return geminiResponse(okBody);
    },
  });
  assert.equal(calls, 2);
  assert.deepEqual(waits, [1234]);
  assert.equal(result.sections.length, 6);

  let callsTwice = 0;
  const waitsTwice = [];
  const resultTwice = await checkWithAI({
    docs, apiKey: 'k',
    retryDelayMs: 100,
    sleepImpl: async function (ms) { waitsTwice.push(ms); },
    fetchImpl: async function () {
      callsTwice += 1;
      if (callsTwice <= 2) return geminiResponse({ error: { message: 'high demand' } }, 503);
      return geminiResponse(okBody);
    },
  });
  assert.equal(callsTwice, 3);
  assert.deepEqual(waitsTwice, [100, 100]);
  assert.equal(resultTwice.sections.length, 6);
});

test('checkWithAI gives up after two 503 retries (three tries) and does not retry other errors', async () => {
  let calls503 = 0;
  await assert.rejects(
    checkWithAI({
      docs, apiKey: 'k', retryDelayMs: 0,
      fetchImpl: async function () {
        calls503 += 1;
        return geminiResponse({ error: { message: 'high demand' } }, 503);
      },
    }),
    err => /Gemini API error \(503\): high demand/.test(err.message) && err.code === 'gemini_busy' && err.status === 503
  );
  assert.equal(calls503, 3);

  let calls400 = 0;
  await assert.rejects(
    checkWithAI({
      docs, apiKey: 'k', retryDelayMs: 0,
      fetchImpl: async function () {
        calls400 += 1;
        return geminiResponse({ error: { message: 'bad key' } }, 400);
      },
    }),
    /Gemini API error \(400\): bad key/
  );
  assert.equal(calls400, 1);

  // 503 then another error: the retry's real error is reported.
  let call = 0;
  await assert.rejects(
    checkWithAI({
      docs, apiKey: 'k', retryDelayMs: 0,
      fetchImpl: async function () {
        call += 1;
        return call === 1
          ? geminiResponse({ error: { message: 'high demand' } }, 503)
          : geminiResponse({ error: { message: 'bad key' } }, 400);
      },
    }),
    /Gemini API error \(400\): bad key/
  );
});

test('checkWithAI handles fenced JSON, invalid shape and API errors', async () => {
  const fenced = '```json\n' + JSON.stringify(aiPayload()) + '\n```';
  const ok = await checkWithAI({
    docs, apiKey: 'k',
    fetchImpl: async () => geminiResponse({ candidates: [{ content: { parts: [{ text: fenced }] } }] }),
  });
  assert.equal(ok.sections.length, 6);

  await assert.rejects(
    checkWithAI({ docs, apiKey: 'k', fetchImpl: async () => geminiResponse({ error: { message: 'bad key' } }, 400) }),
    /Gemini API error \(400\): bad key/
  );
  await assert.rejects(
    checkWithAI({ docs, apiKey: 'k', fetchImpl: async () => geminiResponse({ candidates: [] }) }),
    /empty answer/
  );
  await assert.rejects(
    checkWithAI({ docs, apiKey: 'k', fetchImpl: async () => geminiResponse({ promptFeedback: { blockReason: 'SAFETY' } }) }),
    /blocked/
  );
  await assert.rejects(
    checkWithAI({ docs, apiKey: 'k', fetchImpl: async () => geminiResponse('not json at all') }),
    /unexpected response/
  );
  await assert.rejects(
    checkWithAI({
      docs, apiKey: 'k',
      fetchImpl: async () => geminiResponse({ candidates: [{ content: { parts: [{ text: 'hello there' }] } }] }),
    }),
    /not valid JSON/
  );
  await assert.rejects(
    checkWithAI({ docs, apiKey: 'k', fetchImpl: async () => { throw new Error('socket hang up'); } }),
    /Could not reach Gemini/
  );
  await assert.rejects(checkWithAI({ docs, apiKey: '' }), /Missing Gemini API key/);
});

test('findDocLinks finds docs/learn links and ignores badges, wiki and unrelated links', () => {
  const docsWithLinks = [{
    kind: 'readme',
    name: 'README.md',
    content: [
      '# Next.js',
      '',
      'A small tool that does useful things for you.',
      '',
      'Read https://nextjs.org/docs for the docs.',
      'Read https://nextjs.org/docs/ again.',
      '[Learn Next.js](https://nextjs.org/learn) is a tutorial.',
      'Colors: https://en.wikipedia.org/wiki/RGB_color_model',
      'Follow us at https://twitter.com/example and http://example.com/docs.',
      '[![Build](https://img.shields.io/badge/build-passing-green)](https://github.com/vercel/next.js/actions)',
      '<a href="https://docs.astral.sh/ruff/formatter/">',
      '  <img src="https://img.shields.io/badge/style-ruff-black">',
      '</a>',
    ].join('\n'),
  }];
  assert.deepEqual(findDocLinks(docsWithLinks).map(l => l.url), [
    'https://nextjs.org/docs',
    'https://nextjs.org/learn',
  ]);
  assert.deepEqual(findDocLinks([{ kind: 'readme', name: 'README.md', content: 'A tiny tool for files.' }]), []);
});

test('a docs-site link is shown only for install/run when the AI itself says unclear', async () => {
  const docsWithLinks = [
    {
      kind: 'readme',
      name: 'README.md',
      content: '# Next.js\n\nA small tool that renames your files in bulk.\n\nRead https://nextjs.org/docs for the docs.\n[Learn Next.js](https://nextjs.org/learn) is a tutorial.\n',
    },
    { kind: 'license', name: 'LICENSE', content: 'MIT License\n' },
  ];
  const payload = aiPayload();
  payload.sections = payload.sections.map(function (s) {
    if (s.id === 'install') {
      return { id: 'install', status: 'unclear', quote: '', source: '', note: 'Not clear how to install.', question: 'How do I install it?' };
    }
    if (s.id === 'help') {
      return { id: 'help', status: 'unclear', quote: 'A small tool that renames your files in bulk.', source: 'README.md', note: 'No clear place to ask.', question: 'Where can I ask?' };
    }
    if (s.id === 'contribute') {
      return { id: 'contribute', status: 'missing', quote: '', source: '', note: 'Nothing about helping.', question: 'How can I help?' };
    }
    return s;
  });
  const result = await checkWithAI({
    docs: docsWithLinks,
    apiKey: 'k',
    fetchImpl: async () => geminiResponse({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] }),
  });
  const install = result.sections.find(s => s.id === 'install');
  assert.equal(install.status, 'unclear');
  assert.match(install.quote, /https:\/\/nextjs\.org\/docs/);
  assert.equal(install.source, 'README.md');
  assert.match(install.note, /Not clear how to install\./);
  assert.match(install.note, /docs site/);
  assert.match(install.note, /Check the link before asking/);
  assert.deepEqual(install.docLinks, ['https://nextjs.org/docs', 'https://nextjs.org/learn']);
  assert.equal(install.question, 'How do I install it?');

  // Help is not install/run, so it never gets docs links.
  const help = result.sections.find(s => s.id === 'help');
  assert.equal(help.status, 'unclear');
  assert.deepEqual(help.docLinks, []);
  assert.doesNotMatch(help.note, /docs site/);

  // A missing section is never turned into unclear by this rule.
  const contribute = result.sections.find(s => s.id === 'contribute');
  assert.equal(contribute.status, 'missing');
  assert.deepEqual(contribute.docLinks, []);

  // Found sections stay found and do not get docs links.
  const about = result.sections.find(s => s.id === 'about');
  assert.equal(about.status, 'found');
  assert.deepEqual(about.docLinks, []);
});

test('applyDocsLinkRule leaves missing sections missing', () => {
  const normalized = normalizeAIResult(aiPayload());
  const withLinks = applyDocsLinkRule(normalized, [{
    kind: 'readme',
    name: 'README.md',
    content: 'Read https://nextjs.org/docs for the docs.',
  }]);
  const run = withLinks.sections.find(s => s.id === 'run');
  assert.equal(run.status, 'missing');
  assert.deepEqual(run.docLinks, []);
  const contribute = withLinks.sections.find(s => s.id === 'contribute');
  assert.equal(contribute.status, 'missing');
  assert.deepEqual(contribute.docLinks, []);
});

test('applyDocsLinkRule does nothing when there are no docs links', () => {
  const normalized = normalizeAIResult(aiPayload());
  const same = applyDocsLinkRule(normalized, docs);
  assert.equal(same.sections.find(s => s.id === 'run').status, 'missing');
  assert.deepEqual(same.sections.find(s => s.id === 'run').docLinks, []);
});

test('parseAIJson handles plain, fenced and wrapped JSON', () => {
  assert.deepEqual(parseAIJson('{"a":1}'), { a: 1 });
  assert.deepEqual(parseAIJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseAIJson('Here you go: {"a":1} thanks'), { a: 1 });
  assert.throws(() => parseAIJson('nope'), /not valid JSON/);
});

test('normalizeAIResult drops bad ids/statuses and duplicates', () => {
  const r = normalizeAIResult({
    summary: '  A   summary.  ',
    sections: [
      { id: 'about', status: 'FOUND', quote: 'q', source: 'README.md', note: 'n', question: 'x' },
      { id: 'about', status: 'missing', quote: '', source: '', note: '', question: '' },
      { id: 'install', status: 'maybe', quote: '', source: '', note: '', question: '' },
      { id: 'nonsense', status: 'found', quote: '', source: '', note: '', question: '' },
      { id: 'run', status: ' unclear ', quote: 'q2', note: 'n2', question: 'q?' },
    ],
  });
  assert.equal(r.summary, 'A summary.');
  assert.deepEqual(r.sections.map(s => [s.id, s.status]), [['about', 'found'], ['run', 'unclear']]);
  assert.equal(r.sections[0].question, 'x');
  assert.equal(normalizeAIResult({}), null);
  assert.equal(normalizeAIResult({ sections: [] }), null);
  assert.equal(normalizeAIResult(null), null);
  assert.equal(normalizeAIResult({ sections: [{ id: 'about', status: 'nope' }] }), null);
});

test('normalizeSimilarIssues keeps only clean issue numbers per valid section', () => {
  assert.deepEqual(normalizeSimilarIssues({
    install: [12, '13', 12, 'abc', -1, 0, 1.5, null, ' 14 ', 15, 16],
    Run: [7],
    nonsense: [1],
    license: 'not an array',
  }), {
    install: [12, 13, 14],
    run: [7],
    license: [],
  });
  assert.deepEqual(normalizeSimilarIssues(null), {});
  assert.deepEqual(normalizeSimilarIssues([]), {});
  assert.deepEqual(normalizeSimilarIssues({}), {});
  const r = normalizeAIResult({
    summary: 's',
    sections: [{ id: 'run', status: 'missing', quote: '', source: '', note: '', question: '' }],
    similarIssues: { run: [3, 3, 'x'] },
  });
  assert.deepEqual(r.similarIssues, { run: [3] });
});
