'use strict';

const GITHUB_API = 'https://api.github.com';
const USER_AGENT = 'readme-check';
const GITHUB_TIMEOUT_MS = 15000;

const MAX_README = 24000;
const MAX_CONTRIBUTING = 12000;
const MAX_LICENSE = 8000;

class GitHubError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'GitHubError';
    this.code = code;
    this.status = status || 0;
  }
}

function invalidUrl() {
  return new GitHubError('invalid_url', 'Please paste a GitHub project link, like https://github.com/owner/repo', 400);
}

// Accepts https://github.com/owner/repo, with or without scheme/trailing path/.git.
function parseRepoUrl(input) {
  if (typeof input !== 'string') throw invalidUrl();
  let s = input.trim();
  if (!s) throw invalidUrl();
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    // Bare "owner/repo" is a handy shorthand for a GitHub link.
    if (/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+(?:[/?#].*)?$/.test(s)) s = 'https://github.com/' + s;
    else s = 'https://' + s;
  }
  let u;
  try {
    u = new URL(s);
  } catch (err) {
    throw invalidUrl();
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw invalidUrl();
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'github.com') {
    throw new GitHubError('invalid_url', 'Only github.com links work right now. Paste a link like https://github.com/owner/repo', 400);
  }
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts.length < 2) throw invalidUrl();
  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, '');
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner)) throw invalidUrl();
  if (!/^[A-Za-z0-9._-]+$/.test(repo) || repo === '.' || repo === '..') throw invalidUrl();
  return { owner, repo };
}

function truncate(text, max) {
  if (text.length <= max) return text;
  return text.slice(0, max) + '\n…(cut)';
}

function decodeBase64(content) {
  return Buffer.from(String(content).replace(/\s+/g, ''), 'base64').toString('utf8');
}

function headerValue(res, name) {
  if (!res || !res.headers) return null;
  if (typeof res.headers.get === 'function') return res.headers.get(name);
  return res.headers[name] || null;
}

async function fetchWithTimeout(fetchImpl, url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, timeoutMs);
  try {
    return await fetchImpl(url, Object.assign({}, options, { signal: controller.signal }));
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new GitHubError('timeout', 'GitHub took too long to answer.', 504);
    }
    throw new GitHubError('network', 'Could not reach GitHub.');
  } finally {
    clearTimeout(timer);
  }
}

async function ghFetch(fetchImpl, url, token, timeoutMs) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': USER_AGENT,
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetchWithTimeout(fetchImpl, url, { headers }, timeoutMs || GITHUB_TIMEOUT_MS);
  if (res.status === 404) throw new GitHubError('not_found', 'That GitHub project was not found.', 404);
  if (res.status === 403 || res.status === 429) {
    const remaining = headerValue(res, 'x-ratelimit-remaining');
    if (res.status === 429 || remaining === '0') {
      throw new GitHubError('rate_limited', 'GitHub rate limit reached.', 429);
    }
    throw new GitHubError('github_error', 'GitHub returned ' + res.status + '.', res.status);
  }
  if (!res.ok) throw new GitHubError('github_error', 'GitHub returned ' + res.status + '.', res.status);
  return res;
}

async function fetchText(fetchImpl, url, timeoutMs) {
  const res = await fetchWithTimeout(
    fetchImpl,
    url,
    { headers: { 'User-Agent': USER_AGENT } },
    timeoutMs || GITHUB_TIMEOUT_MS
  );
  if (!res.ok) throw new GitHubError('github_error', 'GitHub returned ' + res.status + '.', res.status);
  return res.text();
}

async function fetchReadme(fetchImpl, api, token, timeoutMs) {
  try {
    const res = await ghFetch(fetchImpl, api + '/readme', token, timeoutMs);
    const json = await res.json();
    const name = (json && json.name) || 'README.md';
    let content = '';
    if (json && typeof json.content === 'string' && json.content) {
      content = decodeBase64(json.content);
    } else if (json && json.download_url) {
      content = await fetchText(fetchImpl, json.download_url, timeoutMs);
    }
    return { name, content };
  } catch (err) {
    if (err instanceof GitHubError && err.code === 'not_found') return null;
    throw err;
  }
}

// A repo folder listing. Missing folders (404) are treated as empty.
async function fetchContentsDir(fetchImpl, url, token, timeoutMs) {
  try {
    const res = await ghFetch(fetchImpl, url, token, timeoutMs);
    const json = await res.json();
    return Array.isArray(json) ? json : [];
  } catch (err) {
    if (err instanceof GitHubError && err.code === 'not_found') return [];
    throw err;
  }
}

// Pick CONTRIBUTING* and LICENSE*/COPYING* files from a root (or .github) listing.
function pickSpecialFiles(entries) {
  const files = (entries || []).filter(function (e) {
    return e && e.type === 'file' && typeof e.name === 'string';
  });
  const contributing = files.find(function (e) {
    return /^contributing(?:\.[a-z0-9]+)?$/i.test(e.name);
  }) || null;
  const license = files.find(function (e) {
    return /^(?:licen[cs]e|copying|unlicense)(?:[.-][a-z0-9.]+)?$/i.test(e.name);
  }) || null;
  return { contributing, license };
}

async function fetchEntryFile(fetchImpl, entry, token, timeoutMs) {
  if (!entry || !entry.url) return null;
  try {
    const res = await ghFetch(fetchImpl, entry.url, token, timeoutMs);
    const json = await res.json();
    const name = (json && json.name) || entry.name || 'file';
    if (json && typeof json.content === 'string' && json.content) {
      return { name, content: decodeBase64(json.content) };
    }
    const downloadUrl = (json && json.download_url) || entry.download_url;
    if (downloadUrl) return { name, content: await fetchText(fetchImpl, downloadUrl, timeoutMs) };
    return null;
  } catch (err) {
    if (err instanceof GitHubError && err.code === 'not_found') return null;
    throw err;
  }
}

async function fetchIssues(fetchImpl, api, token, timeoutMs) {
  try {
    const res = await ghFetch(
      fetchImpl,
      api + '/issues?state=all&per_page=100&sort=updated&direction=desc',
      token,
      timeoutMs
    );
    const json = await res.json();
    if (!Array.isArray(json)) return [];
    return json
      .filter(function (i) { return i && !i.pull_request; })
      .map(function (i) {
        return {
          number: i.number,
          title: i.title || '',
          state: i.state || 'open',
          url: i.html_url || '',
          comments: typeof i.comments === 'number' ? i.comments : 0,
          labels: Array.isArray(i.labels)
            ? i.labels.map(function (l) { return typeof l === 'string' ? l : (l && l.name) || ''; })
            : [],
          createdAt: i.created_at || '',
          updatedAt: i.updated_at || '',
          body: String(i.body || '').slice(0, 1500),
        };
      });
  } catch (err) {
    if (err instanceof GitHubError && (err.code === 'not_found' || err.status === 410)) return [];
    throw err;
  }
}

function mapRepo(meta, owner, repo) {
  return {
    owner: (meta.owner && meta.owner.login) || owner,
    name: meta.name || repo,
    fullName: meta.full_name || owner + '/' + repo,
    url: meta.html_url || 'https://github.com/' + owner + '/' + repo,
    description: meta.description || '',
    stars: typeof meta.stargazers_count === 'number' ? meta.stargazers_count : 0,
    language: meta.language || '',
    pushedAt: meta.pushed_at || '',
    openIssues: typeof meta.open_issues_count === 'number' ? meta.open_issues_count : 0,
    archived: Boolean(meta.archived),
    defaultBranch: meta.default_branch || '',
  };
}

async function fetchRepoData(options) {
  const { owner, repo, token, fetchImpl = fetch, timeoutMs = GITHUB_TIMEOUT_MS } = options || {};
  const api = GITHUB_API + '/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo);

  const repoRes = await ghFetch(fetchImpl, api, token, timeoutMs);
  const meta = await repoRes.json();
  if (!meta || typeof meta !== 'object' || typeof meta.full_name !== 'string') {
    throw new GitHubError('github_error', 'Unexpected response from GitHub.', 502);
  }

  const results = await Promise.all([
    fetchReadme(fetchImpl, api, token, timeoutMs),
    fetchContentsDir(fetchImpl, api + '/contents', token, timeoutMs),
    fetchContentsDir(fetchImpl, api + '/contents/.github', token, timeoutMs),
    fetchIssues(fetchImpl, api, token, timeoutMs),
  ]);
  const readme = results[0];
  const entries = results[1].concat(results[2]);
  const issues = results[3];

  // Root files first, then .github/, for both CONTRIBUTING and LICENSE.
  const picked = pickSpecialFiles(entries);
  const files = await Promise.all([
    fetchEntryFile(fetchImpl, picked.contributing, token, timeoutMs),
    fetchEntryFile(fetchImpl, picked.license, token, timeoutMs),
  ]);
  const contributing = files[0];
  const license = files[1];

  const docs = [];
  if (readme && readme.content.trim()) {
    docs.push({ kind: 'readme', name: readme.name, content: truncate(readme.content, MAX_README) });
  }
  if (contributing && contributing.content.trim()) {
    docs.push({ kind: 'contributing', name: contributing.name, content: truncate(contributing.content, MAX_CONTRIBUTING) });
  }
  if (license && license.content.trim()) {
    docs.push({ kind: 'license', name: license.name, content: truncate(license.content, MAX_LICENSE) });
  }

  return { repo: mapRepo(meta, owner, repo), docs, issues };
}

module.exports = {
  GitHubError,
  parseRepoUrl,
  fetchRepoData,
  pickSpecialFiles,
  truncate,
  decodeBase64,
  MAX_README,
  MAX_CONTRIBUTING,
  MAX_LICENSE,
  GITHUB_TIMEOUT_MS,
};
