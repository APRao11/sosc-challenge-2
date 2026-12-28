'use strict';

// Helpers for showing GitHub issues.
// Similar questions are picked by the AI (see lib/ai.js); pickIssuesByNumber only
// keeps numbers that really exist in the issues we fetched from GitHub.

function mapIssue(issue) {
  return {
    number: issue.number,
    title: issue.title || '',
    url: issue.url || '',
    state: issue.state || 'open',
    comments: issue.comments || 0,
  };
}

function pickIssuesByNumber(issues, numbers, limit) {
  const max = typeof limit === 'number' ? limit : 3;
  if (!Array.isArray(issues) || !Array.isArray(numbers) || !numbers.length) return [];
  const byNumber = new Map();
  issues.forEach(function (issue) {
    if (issue && typeof issue.number === 'number' && !byNumber.has(issue.number)) {
      byNumber.set(issue.number, issue);
    }
  });
  const out = [];
  const seen = new Set();
  for (const number of numbers) {
    if (out.length >= max) break;
    if (seen.has(number)) continue;
    seen.add(number);
    const issue = byNumber.get(number);
    if (issue) out.push(mapIssue(issue));
  }
  return out;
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

module.exports = { pickIssuesByNumber, getGoodFirstIssues };
