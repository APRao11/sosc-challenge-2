'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { runCheck, AppError, AI_MESSAGES } = require('../lib/check');

function b64(text) {
  return Buffer.from(text, 'utf8').toString('base64');
}

function jsonResponse(status, body, headers) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers || {}),
    async json() { return body; },
    async text() { return typeof body === 'string' ? body : JSON.stringify(body); },
  };
}

const API = 'https://api.github.com/repos/acme/demo';

function githubRoutes(extra) {
  return Object.assign({
    [API]: jsonResponse(200, {
      full_name: 'acme/demo', name: 'demo', owner: { login: 'acme' },
      html_url: 'https://github.com/acme/demo', description: 'A demo',
      stargazers_count: 5, language: 'JavaScript', pushed_at: '2026-12-01T10:00:00Z',
      open_issues_count: 1, archived: false, default_branch: 'main',
    }),
    [API + '/readme']: jsonResponse(200, { name: 'README.md', content: b64('# Demo\n\nA demo project that shows how things work.\n\n## Install\nnpm install\n\n## Usage\nnpm start\n') }),
    [API + '/contents']: jsonResponse(200, []),
    [API + '/contents/.github']: jsonResponse(404, { message: 'Not Found' }),
    [API + '/issues']: jsonResponse(200, [
      { number: 3, title: 'How can I contribute?', state: 'open', html_url: 'https://github.com/acme/demo/issues/3', comments: 0, labels: [], body: 'I would like to help with a pull request.' },
    ]),
  }, extra || {});
}

const GEMINI_URL_RE = /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\//;

function aiAnswer(overrides) {
  const sections = [
    { id: 'about', status: 'found', quote: 'A demo project that shows how things work.', source: 'README.md', note: 'Describes it.', question: '' },
    { id: 'install', status: 'found', quote: 'npm install', source: 'README.md', note: 'Install command.', question: '' },
    { id: 'run', status: 'found', quote: 'npm start', source: 'README.md', note: 'Run command.', question: '' },
    { id: 'contribute', status: 'missing', quote: '', source: '', note: 'Nothing.', question: 'How can I contribute?' },
    { id: 'help', status: 'missing', quote: '', source: '', note: 'Nothing.', question: 'Where can I ask?' },
    { id: 'license', status: 'found', quote: 'MIT License (pretend)', source: 'README.md', note: 'MIT.', question: '' },
  ];
  return {
    summary: 'Demo shows how things work. It is for testing.',
    sections: sections.map(function (s) { return Object.assign({}, s, (overrides || {})[s.id] || {}); }),
    similarIssues: { about: [], install: [], run: [], contribute: [3], help: [999], license: [] },
  };
}

function geminiOk(payload) {
  return jsonResponse(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(payload || aiAnswer()) }] } }] });
}

function makeFetcher(routes, geminiHandler) {
  const calls = [];
  async function fetchImpl(url, options) {
    calls.push({ url, options });
    if (GEMINI_URL_RE.test(url)) {
      if (geminiHandler) return geminiHandler(url, options);
      throw new Error('Unexpected Gemini call');
    }
    const key = Object.keys(routes).find(function (k) { return url === k || url.startsWith(k + '?'); });
    if (key === undefined) throw new Error('Unexpected request: ' + url);
    const value = routes[key];
    return typeof value === 'function' ? value(url, options) : value;
  }
  return { fetchImpl, calls };
}

test('runCheck uses AI when key is set, verifies quotes and flags rejected ones', async () => {
  const routes = githubRoutes({
    [API + '/contents']: jsonResponse(200, [{ name: 'LICENSE', type: 'file', url: API + '/contents/LICENSE' }]),
    [API + '/contents/LICENSE']: jsonResponse(200, { name: 'LICENSE', content: b64('MIT License\n\nCopyright 2026') }),
  });
  const { fetchImpl, calls } = makeFetcher(routes, function (url, options) {
    assert.equal(options.headers['x-goog-api-key'], 'test-key');
    assert.equal(options.headers.Authorization, undefined);
    const prompt = JSON.parse(options.body).contents[0].parts[0].text;
    assert.ok(prompt.includes('#3 (open) How can I contribute?'), 'issue list should be sent to the AI');
    return geminiOk(aiAnswer({ license: { quote: 'MIT License', source: 'LICENSE' } }));
  });
  const { report, aiErrorDetails } = await runCheck('https://github.com/acme/demo', {
    githubToken: 'gh-token', geminiKey: 'test-key', fetchImpl,
  });
  assert.equal(report.mode, 'ai');
  assert.equal(report.aiStatus, 'ok');
  assert.equal(report.model, 'gemini-3.5-flash-lite');
  assert.equal(report.aiMessage, '');
  assert.equal(aiErrorDetails, '');
  assert.equal(report.summary, 'Demo shows how things work. It is for testing.');
  assert.equal(report.repo.fullName, 'acme/demo');
  const byId = Object.fromEntries(report.sections.map(s => [s.id, s]));
  assert.equal(byId.license.status, 'found');
  assert.equal(byId.license.source, 'LICENSE');
  assert.equal(byId.license.aiQuoteRejected, false);
  assert.equal(byId.contribute.status, 'missing');
  assert.equal(report.similarChecked, true);
  assert.deepEqual(byId.contribute.similar.map(i => i.number), [3]);
  assert.equal(byId.contribute.similarChecked, true);
  // The AI invented issue #999, which is not in the fetched issues, so it is dropped.
  assert.deepEqual(byId.help.similar, []);
  assert.equal(byId.help.similarChecked, true);
  // Found sections never show similar issues.
  assert.deepEqual(byId.about.similar, []);
  // GitHub token was sent to GitHub, and never to Gemini.
  const ghCalls = calls.filter(c => c.url.startsWith('https://api.github.com'));
  assert.ok(ghCalls.length >= 4);
  for (const c of ghCalls) assert.equal(c.options.headers.Authorization, 'Bearer gh-token');
  // The key is never present in the returned report.
  assert.ok(!JSON.stringify(report).includes('test-key'));
  assert.ok(!JSON.stringify(report).includes('gh-token'));
});

test('runCheck shows docs links for an AI-unclear install section without repeating the quoted link', async () => {
  const routes = githubRoutes({
    [API + '/readme']: jsonResponse(200, {
      name: 'README.md',
      content: b64('# Next.js\n\nA demo project that shows how things work.\n\nRead https://nextjs.org/docs for the docs.\n[Learn Next.js](https://nextjs.org/learn) is a tutorial.\n\n## Usage\nnpm start\n'),
    }),
  });
  const { fetchImpl } = makeFetcher(routes, function () {
    return geminiOk(aiAnswer({
      install: { status: 'unclear', quote: '', source: '', note: 'Not clear how to install.', question: 'How do I install it?' },
    }));
  });
  const { report } = await runCheck('acme/demo', { geminiKey: 'k', fetchImpl });
  const install = report.sections.find(s => s.id === 'install');
  assert.equal(install.status, 'unclear');
  assert.equal(install.aiQuoteRejected, false);
  assert.equal(install.usedAI, true);
  // The docs link is already in the quote, so only the other link is listed.
  assert.deepEqual(install.docLinks, ['https://nextjs.org/learn']);
  assert.match(install.quote, /https:\/\/nextjs\.org\/docs/);
  assert.match(install.note, /Check the link before asking/);
});

test('runCheck leaves a missing install section missing even when the files link to docs', async () => {
  const routes = githubRoutes({
    [API + '/readme']: jsonResponse(200, {
      name: 'README.md',
      content: b64('# TheAlgorithms\n\nA demo project that shows how things work.\n\n<a href="https://docs.astral.sh/ruff/formatter/">\n  <img src="https://img.shields.io/badge/style-ruff-black">\n</a>\n\n## Usage\nnpm start\n'),
    }),
  });
  const { fetchImpl } = makeFetcher(routes, function () {
    return geminiOk(aiAnswer({
      install: { status: 'missing', quote: '', source: '', note: 'No install steps.', question: 'How do I install it?' },
    }));
  });
  const { report } = await runCheck('acme/demo', { geminiKey: 'k', fetchImpl });
  const install = report.sections.find(s => s.id === 'install');
  assert.equal(install.status, 'missing');
  assert.equal(install.usedAI, true);
  assert.deepEqual(install.docLinks, []);
});

test('runCheck rejects an AI quote that is not in the files, with no crash', async () => {
  const { fetchImpl } = makeFetcher(githubRoutes(), function () {
    return geminiOk(aiAnswer({
      license: { status: 'found', quote: 'This project is licensed under the MIT license.', source: 'README.md', note: 'MIT.', question: '' },
    }));
  });
  const { report } = await runCheck('acme/demo', { geminiKey: 'k', fetchImpl });
  assert.equal(report.mode, 'ai');
  const license = report.sections.find(s => s.id === 'license');
  assert.equal(license.aiQuoteRejected, true);
  assert.equal(license.status, 'missing'); // rules find nothing
  assert.equal(license.usedAI, false);
  assert.equal(license.similarChecked, false);
  assert.equal(report.sections.find(s => s.id === 'about').usedAI, true);
});

test('runCheck falls back to rules when Gemini fails, without leaking the key', async () => {
  const { fetchImpl } = makeFetcher(githubRoutes(), function () {
    return jsonResponse(401, { error: { message: 'API key test-key not valid' } });
  });
  const { report, aiErrorDetails } = await runCheck('acme/demo', { geminiKey: 'test-key', fetchImpl });
  assert.equal(report.mode, 'rules');
  assert.equal(report.aiStatus, 'failed');
  assert.equal(report.summary, '');
  assert.equal(report.model, '');
  assert.equal(report.aiMessage, AI_MESSAGES.failed);
  assert.match(aiErrorDetails, /Gemini API error \(401\)/);
  assert.ok(!JSON.stringify(report).includes('test-key'));
  const byId = Object.fromEntries(report.sections.map(s => [s.id, s]));
  assert.equal(byId.about.status, 'found');
  assert.equal(byId.install.status, 'found');
  assert.equal(byId.run.status, 'found');
  assert.equal(byId.contribute.status, 'missing');
  // Without a working AI, similar questions are not guessed by word matching.
  assert.equal(report.similarChecked, false);
  for (const s of report.sections) {
    assert.deepEqual(s.similar, [], s.id);
    assert.equal(s.similarChecked, false, s.id);
  }
  // Every section that isn't found still gets a short note explaining why.
  for (const s of report.sections) {
    if (s.status !== 'found') assert.ok(s.note.length > 0, s.id);
  }
});

test('runCheck retries a busy Gemini twice and says Gemini is busy when it still fails', async () => {
  let geminiCalls = 0;
  const { fetchImpl } = makeFetcher(githubRoutes(), function () {
    geminiCalls += 1;
    return jsonResponse(503, { error: { message: 'high demand' } });
  });
  const { report, aiErrorDetails } = await runCheck('acme/demo', {
    geminiKey: 'k', fetchImpl, aiRetryDelayMs: 0,
  });
  assert.equal(geminiCalls, 3);
  assert.equal(report.mode, 'rules');
  assert.equal(report.aiStatus, 'failed');
  assert.equal(report.aiMessage, AI_MESSAGES.busy);
  assert.match(report.aiMessage, /Gemini is busy/);
  assert.match(aiErrorDetails, /Gemini API error \(503\)/);
});

test('runCheck without a key uses rules only and makes no Gemini call', async () => {
  const { fetchImpl, calls } = makeFetcher(githubRoutes());
  const { report } = await runCheck('acme/demo', { fetchImpl });
  assert.equal(report.mode, 'rules');
  assert.equal(report.aiStatus, 'disabled');
  assert.equal(report.aiMessage, AI_MESSAGES.disabled);
  assert.equal(report.summary, '');
  assert.equal(calls.some(c => GEMINI_URL_RE.test(c.url)), false);
});

test('runCheck skips AI when there are no docs at all', async () => {
  const routes = githubRoutes({
    [API + '/readme']: jsonResponse(404, { message: 'Not Found' }),
  });
  const { fetchImpl, calls } = makeFetcher(routes);
  const { report } = await runCheck('acme/demo', { geminiKey: 'k', fetchImpl });
  assert.equal(report.aiStatus, 'skipped');
  assert.equal(report.mode, 'rules');
  assert.equal(report.aiMessage, AI_MESSAGES.skipped);
  assert.equal(calls.some(c => GEMINI_URL_RE.test(c.url)), false);
  for (const s of report.sections) assert.equal(s.status, 'missing');
});

test('runCheck maps bad links, missing repos and rate limits to friendly errors', async () => {
  const offline = makeFetcher({});
  await assert.rejects(
    runCheck('https://gitlab.com/a/b', { fetchImpl: offline.fetchImpl }),
    err => err instanceof AppError && err.status === 400 && /Only github\.com/.test(err.message)
  );
  await assert.rejects(
    runCheck('', { fetchImpl: offline.fetchImpl }),
    err => err instanceof AppError && err.status === 400
  );

  const missing = makeFetcher({ [API]: jsonResponse(404, { message: 'Not Found' }) });
  await assert.rejects(
    runCheck('acme/demo', { fetchImpl: missing.fetchImpl }),
    err => err instanceof AppError && err.status === 404 && /wasn't found/.test(err.message)
  );

  const limited = makeFetcher({ [API]: jsonResponse(403, { message: 'rate limit' }, { 'x-ratelimit-remaining': '0' }) });
  await assert.rejects(
    runCheck('acme/demo', { fetchImpl: limited.fetchImpl }),
    err => err instanceof AppError && err.status === 429 && /limiting requests/.test(err.message)
  );

  const down = makeFetcher({ [API]: () => { throw new Error('offline'); } });
  await assert.rejects(
    runCheck('acme/demo', { fetchImpl: down.fetchImpl }),
    err => err instanceof AppError && err.status === 502 && /Couldn't reach GitHub/.test(err.message)
  );

  const slow = makeFetcher({
    [API]: function (url, options) {
      return new Promise(function (resolve, reject) {
        options.signal.addEventListener('abort', function () {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    },
  });
  await assert.rejects(
    runCheck('acme/demo', { fetchImpl: slow.fetchImpl, githubTimeoutMs: 10 }),
    err => err instanceof AppError && err.status === 504 && /taking too long/.test(err.message)
  );
});
