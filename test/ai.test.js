'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_MODEL,
  buildPrompt,
  parseAIJson,
  normalizeAIResult,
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
  };
}

test('buildPrompt includes files, all six ids and no secrets', () => {
  const p = buildPrompt({ docs, repo: { fullName: 'acme/demo', description: 'Renames files' } });
  assert.match(p, /GitHub project: acme\/demo — Renames files/);
  assert.match(p, /=== FILE: README\.md \(kind: readme\) ===/);
  assert.match(p, /A small tool that renames your files in bulk\./);
  assert.match(p, /=== FILE: LICENSE \(kind: license\) ===/);
  for (const id of ['about', 'install', 'run', 'contribute', 'help', 'license']) {
    assert.ok(p.includes('"' + id + '"'), 'missing id ' + id);
  }
  assert.match(p, /Return ONLY valid JSON/);
  assert.match(buildPrompt({ docs: [] }), /No README, CONTRIBUTING or LICENSE file was found/);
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
  const result = await checkWithAI({ docs, repo: { fullName: 'acme/demo' }, apiKey: 'secret-key', fetchImpl });
  assert.ok(captured.url.includes('/v1beta/models/gemini-3.5-flash-lite:generateContent'));
  assert.equal(captured.options.method, 'POST');
  assert.equal(captured.options.headers['x-goog-api-key'], 'secret-key');
  assert.equal(captured.body.generationConfig.responseMimeType, 'application/json');
  assert.ok(captured.body.systemInstruction.parts[0].text.length > 20);
  assert.ok(captured.body.contents[0].parts[0].text.includes('A small tool that renames your files in bulk.'));
  assert.ok(!captured.url.includes('secret-key'), 'key must not be in the URL');

  assert.equal(result.summary, aiPayload().summary);
  assert.equal(result.sections.length, 6);
  assert.deepEqual(result.sections.map(s => s.id), ['about', 'install', 'run', 'contribute', 'help', 'license']);
  assert.equal(result.sections[0].status, 'found');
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
