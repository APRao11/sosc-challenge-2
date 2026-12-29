'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  GitHubError,
  parseRepoUrl,
  fetchRepoData,
  pickSpecialFiles,
  truncate,
  decodeBase64,
} = require('../lib/github');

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

function makeFetcher(routes) {
  const calls = [];
  async function fetchImpl(url, options) {
    calls.push({ url, options });
    const key = Object.keys(routes).find(function (k) { return url === k || url.startsWith(k + '?'); });
    if (key === undefined) throw new Error('Unexpected request in test: ' + url);
    const value = routes[key];
    return typeof value === 'function' ? value(url, options) : value;
  }
  return { fetchImpl, calls };
}

test('parseRepoUrl accepts normal GitHub links', () => {
  const cases = [
    ['https://github.com/owner/repo', 'owner', 'repo'],
    ['https://github.com/owner/repo/', 'owner', 'repo'],
    ['https://github.com/owner/repo.git', 'owner', 'repo'],
    ['https://www.github.com/owner/repo/tree/main/src', 'owner', 'repo'],
    ['http://github.com/owner/repo?tab=readme', 'owner', 'repo'],
    ['github.com/owner/repo', 'owner', 'repo'],
    ['owner/repo', 'owner', 'repo'],
    ['owner/repo/README.md', 'owner', 'repo'],
    ['  https://github.com/My-Org/my.repo_name  ', 'My-Org', 'my.repo_name'],
  ];
  for (const [input, owner, repo] of cases) {
    assert.deepEqual(parseRepoUrl(input), { owner, repo }, input);
  }
});

test('parseRepoUrl rejects bad input', () => {
  const bad = ['', '   ', 'https://gitlab.com/a/b', 'https://github.com/onlyowner', 'https://github.com/', 'not a url', 'javascript:alert(1)', 'https://github.com/-bad/repo', 'https://github.com/owner/..'];
  for (const input of bad) {
    assert.throws(() => parseRepoUrl(input), function (err) {
      return err instanceof GitHubError && err.code === 'invalid_url';
    }, input);
  }
});

test('pickSpecialFiles finds CONTRIBUTING and LICENSE variants, ignoring folders', () => {
  const picked = pickSpecialFiles([
    { name: 'src', type: 'dir', url: 'u-src' },
    { name: 'CONTRIBUTING.md', type: 'file', url: 'u-c' },
    { name: 'LICENSE', type: 'file', url: 'u-l' },
    { name: 'licence.txt', type: 'file', url: 'u-l2' },
    { name: 'COPYING', type: 'file', url: 'u-copy' },
  ]);
  assert.equal(picked.contributing.name, 'CONTRIBUTING.md');
  assert.equal(picked.license.name, 'LICENSE');
  assert.equal(pickSpecialFiles([]).contributing, null);
  assert.equal(pickSpecialFiles([]).license, null);
  assert.equal(pickSpecialFiles([{ name: 'LICENSE', type: 'dir' }]).license, null);
});

test('fetchRepoData fetches repo, readme, contributing, license and issues', async () => {
  const api = 'https://api.github.com/repos/acme/demo';
  const routes = {
    [api]: jsonResponse(200, {
      full_name: 'acme/demo',
      name: 'demo',
      owner: { login: 'acme' },
      html_url: 'https://github.com/acme/demo',
      description: 'A demo project',
      stargazers_count: 12,
      language: 'JavaScript',
      pushed_at: '2026-12-01T10:00:00Z',
      open_issues_count: 3,
      archived: false,
      default_branch: 'main',
    }),
    [api + '/readme']: jsonResponse(200, { name: 'README.md', content: b64('# Demo\n\nA demo project for testing.') }),
    [api + '/contents']: jsonResponse(200, [
      { name: 'CONTRIBUTING.md', type: 'file', url: api + '/contents/CONTRIBUTING.md' },
      { name: 'LICENSE', type: 'file', url: api + '/contents/LICENSE' },
      { name: 'src', type: 'dir', url: api + '/contents/src' },
    ]),
    [api + '/contents/.github']: jsonResponse(404, { message: 'Not Found' }),
    [api + '/contents/CONTRIBUTING.md']: jsonResponse(200, { name: 'CONTRIBUTING.md', content: b64('Open a pull request to help.') }),
    [api + '/contents/LICENSE']: jsonResponse(200, { name: 'LICENSE', content: b64('MIT License\n\nCopyright 2026') }),
    [api + '/issues']: jsonResponse(200, [
      { number: 1, title: 'Install fails', state: 'open', html_url: 'https://github.com/acme/demo/issues/1', comments: 2, labels: [{ name: 'bug' }], body: 'npm install fails', pull_request: undefined },
      { number: 2, title: 'A PR', state: 'open', html_url: 'https://github.com/acme/demo/pull/2', comments: 0, labels: [], body: '', pull_request: {} },
    ]),
  };
  const { fetchImpl } = makeFetcher(routes);
  const data = await fetchRepoData({ owner: 'acme', repo: 'demo', token: 'tok', fetchImpl });

  assert.equal(data.repo.fullName, 'acme/demo');
  assert.equal(data.repo.stars, 12);
  assert.equal(data.repo.pushedAt, '2026-12-01T10:00:00Z');
  assert.equal(data.repo.archived, false);

  assert.deepEqual(data.docs.map(d => d.kind), ['readme', 'contributing', 'license']);
  assert.equal(data.docs[0].name, 'README.md');
  assert.match(data.docs[0].content, /A demo project for testing/);
  assert.equal(data.docs[1].name, 'CONTRIBUTING.md');
  assert.match(data.docs[1].content, /pull request/);
  assert.equal(data.docs[2].name, 'LICENSE');
  assert.match(data.docs[2].content, /MIT License/);

  assert.equal(data.issues.length, 1);
  assert.equal(data.issues[0].number, 1);
  assert.deepEqual(data.issues[0].labels, ['bug']);
});

test('fetchRepoData works without README and picks .github files', async () => {
  const api = 'https://api.github.com/repos/acme/mini';
  const routes = {
    [api]: jsonResponse(200, { full_name: 'acme/mini', name: 'mini', owner: { login: 'acme' }, default_branch: 'main' }),
    [api + '/readme']: jsonResponse(404, { message: 'Not Found' }),
    [api + '/contents']: jsonResponse(200, []),
    [api + '/contents/.github']: jsonResponse(200, [
      { name: 'CONTRIBUTING.md', type: 'file', url: api + '/contents/.github/CONTRIBUTING.md' },
    ]),
    [api + '/contents/.github/CONTRIBUTING.md']: jsonResponse(200, { name: 'CONTRIBUTING.md', content: b64('Say hi in an issue first.') }),
    [api + '/issues']: jsonResponse(410, { message: 'Issues are disabled' }),
  };
  const { fetchImpl } = makeFetcher(routes);
  const data = await fetchRepoData({ owner: 'acme', repo: 'mini', fetchImpl });
  assert.deepEqual(data.docs.map(d => d.kind), ['contributing']);
  assert.equal(data.docs[0].name, 'CONTRIBUTING.md');
  assert.equal(data.issues.length, 0);
});

test('fetchRepoData maps GitHub errors', async () => {
  const api = 'https://api.github.com/repos/acme/missing';
  const notFound = makeFetcher({ [api]: jsonResponse(404, { message: 'Not Found' }) });
  await assert.rejects(
    fetchRepoData({ owner: 'acme', repo: 'missing', fetchImpl: notFound.fetchImpl }),
    err => err instanceof GitHubError && err.code === 'not_found' && err.status === 404
  );

  const limited = makeFetcher({ [api]: jsonResponse(403, { message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0' }) });
  await assert.rejects(
    fetchRepoData({ owner: 'acme', repo: 'missing', fetchImpl: limited.fetchImpl }),
    err => err instanceof GitHubError && err.code === 'rate_limited' && err.status === 429
  );

  const offline = makeFetcher({ [api]: () => { throw new Error('network down'); } });
  await assert.rejects(
    fetchRepoData({ owner: 'acme', repo: 'missing', fetchImpl: offline.fetchImpl }),
    err => err instanceof GitHubError && err.code === 'network'
  );
});

test('fetchRepoData times out a slow GitHub request', async () => {
  const api = 'https://api.github.com/repos/acme/slow';
  const slow = makeFetcher({
    [api]: function (url, options) {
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
    fetchRepoData({ owner: 'acme', repo: 'slow', fetchImpl: slow.fetchImpl, timeoutMs: 10 }),
    err => err instanceof GitHubError && err.code === 'timeout' && err.status === 504
  );
});

test('decodeBase64 and truncate helpers', () => {
  assert.equal(decodeBase64(b64('héllo')), 'héllo');
  assert.equal(truncate('short', 10), 'short');
  assert.equal(truncate('0123456789abcdef', 10), '0123456789\n…(cut)');
});
