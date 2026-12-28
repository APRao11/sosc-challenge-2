'use strict';

// Finds project issues that look like questions beginners would ask about a section.
// Simple keyword scoring on title/labels/body; no extra API calls.

const SECTION_KEYWORDS = {
  about: ['what is', 'what does', 'description', 'readme', 'explain', 'overview', 'understand'],
  install: ['install', 'installation', 'setup', 'set up', 'dependency', 'dependencies', 'requirements', 'build', 'package'],
  run: ['run', 'start', 'usage', 'example', 'command', 'not working', "doesn't work", 'does not work', 'error', 'crash', 'launch', 'how to use'],
  contribute: ['contribut*', 'pull request', 'fork', 'good first issue', 'help wanted', 'hacktoberfest', 'beginner'],
  help: ['help', 'question', 'how do i', 'how to', 'support', 'stuck', 'confused', 'problem', 'trouble'],
  license: ['license', 'licence', 'mit', 'apache', 'gpl', 'copyright', 'commercial', 'permission'],
};

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function keywordMatches(lowerText, keyword) {
  if (keyword.charAt(keyword.length - 1) === '*') {
    const stem = keyword.slice(0, -1).toLowerCase();
    return new RegExp('\\b' + escapeRe(stem)).test(lowerText);
  }
  const kw = keyword.toLowerCase();
  if (kw.indexOf(' ') !== -1 || kw.indexOf("'") !== -1) return lowerText.includes(kw);
  return new RegExp('\\b' + escapeRe(kw) + '\\b').test(lowerText);
}

function scoreText(text, keywords, weight) {
  if (!text) return 0;
  const lower = String(text).toLowerCase();
  let score = 0;
  for (const kw of keywords) {
    if (keywordMatches(lower, kw)) score += weight;
  }
  return score;
}

function mapIssue(issue) {
  return {
    number: issue.number,
    title: issue.title || '',
    url: issue.url || '',
    state: issue.state || 'open',
    comments: issue.comments || 0,
  };
}

function findSimilarIssues(issues, sectionId, limit) {
  const max = typeof limit === 'number' ? limit : 3;
  const keywords = SECTION_KEYWORDS[sectionId];
  if (!keywords || !Array.isArray(issues) || !issues.length) return [];
  const scored = [];
  for (const issue of issues) {
    if (!issue) continue;
    const labels = Array.isArray(issue.labels) ? issue.labels.join(' ') : '';
    const titleAndLabels = String(issue.title || '') + ' ' + labels;
    const body = String(issue.body || '').slice(0, 1500);
    const score = scoreText(titleAndLabels, keywords, 3) + scoreText(body, keywords, 1);
    if (score > 0) scored.push({ issue: issue, score: score });
  }
  scored.sort(function (a, b) {
    return b.score - a.score ||
      String(b.issue.updatedAt || '').localeCompare(String(a.issue.updatedAt || '')) ||
      (b.issue.comments || 0) - (a.issue.comments || 0);
  });
  return scored.slice(0, max).map(function (entry) { return mapIssue(entry.issue); });
}

function getGoodFirstIssues(issues, limit) {
  const max = typeof limit === 'number' ? limit : 5;
  if (!Array.isArray(issues)) return [];
  return issues
    .filter(function (issue) {
      return issue && issue.state === 'open' &&
        Array.isArray(issue.labels) &&
        issue.labels.some(function (l) { return /good[\s_-]*first[\s_-]*issue/i.test(String(l)); });
    })
    .slice(0, max)
    .map(mapIssue);
}

module.exports = { SECTION_KEYWORDS, findSimilarIssues, getGoodFirstIssues };
