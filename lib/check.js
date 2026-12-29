'use strict';

const { parseRepoUrl, fetchRepoData, GitHubError } = require('./github');
const { checkWithRules } = require('./checker');
const { checkWithAI, DEFAULT_MODEL } = require('./ai');
const { buildReport } = require('./report');

class AppError extends Error {
  constructor(status, message, code) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code || 'error';
  }
}

const AI_MESSAGES = {
  disabled: 'AI is not set up (no GEMINI_API_KEY), so these results come from simple word rules.',
  failed: 'The AI check failed, so these results come from simple word rules.',
  busy: 'Gemini is busy right now (too many requests), so these results come from simple word rules. Wait a minute and try again.',
  skipped: 'No README, CONTRIBUTING or LICENSE file was found, so there was nothing for AI to read.',
};

function mapGithubError(err) {
  if (!(err instanceof GitHubError)) return null;
  if (err.code === 'invalid_url') return new AppError(err.status || 400, err.message, err.code);
  if (err.code === 'not_found') return new AppError(404, "That GitHub project wasn't found. Check the link and try again.", 'not_found');
  if (err.code === 'rate_limited') {
    return new AppError(429, 'GitHub is limiting requests right now. Wait a few minutes and try again, or add a GITHUB_TOKEN to .env.', 'rate_limited');
  }
  if (err.code === 'timeout') return new AppError(504, 'GitHub is taking too long to answer. Try again in a moment.', 'timeout');
  if (err.code === 'network') return new AppError(502, "Couldn't reach GitHub. Check your internet connection and try again.", 'network');
  return new AppError(502, "Couldn't load the project from GitHub. Try again in a moment.", 'github_error');
}

// Full check for one GitHub link. Returns { report, aiErrorDetails }.
async function runCheck(inputUrl, options) {
  const opts = options || {};
  const { githubToken, geminiKey, fetchImpl = fetch } = opts;
  const model = opts.geminiModel || DEFAULT_MODEL;

  let parsed;
  try {
    parsed = parseRepoUrl(inputUrl);
  } catch (err) {
    const mapped = mapGithubError(err);
    if (mapped) throw mapped;
    throw err;
  }

  let data;
  try {
    data = await fetchRepoData({
      owner: parsed.owner,
      repo: parsed.repo,
      token: githubToken,
      fetchImpl: fetchImpl,
      timeoutMs: opts.githubTimeoutMs,
    });
  } catch (err) {
    const mapped = mapGithubError(err);
    if (mapped) throw mapped;
    throw err;
  }

  const rules = checkWithRules(data.docs);

  let ai = null;
  let aiStatus = 'disabled';
  let aiErrorDetails = '';
  let aiBusy = false;
  if (geminiKey) {
    if (!data.docs.length) {
      aiStatus = 'skipped';
    } else {
      aiStatus = 'failed';
      try {
        ai = await checkWithAI({
          docs: data.docs,
          repo: data.repo,
          issues: data.issues,
          apiKey: geminiKey,
          model: model,
          fetchImpl: fetchImpl,
          timeoutMs: opts.aiTimeoutMs,
          retryDelayMs: opts.aiRetryDelayMs,
        });
        aiStatus = 'ok';
      } catch (err) {
        ai = null;
        aiStatus = 'failed';
        aiErrorDetails = String((err && err.message) || err);
        aiBusy = Boolean(err && (err.code === 'gemini_busy' || err.status === 503));
      }
    }
  }

  const report = buildReport({
    repo: data.repo,
    docs: data.docs,
    issues: data.issues,
    rules: rules,
    ai: ai,
    aiStatus: aiStatus,
    model: model,
  });
  report.aiMessage = aiStatus === 'ok'
    ? ''
    : (aiBusy ? AI_MESSAGES.busy : (AI_MESSAGES[aiStatus] || ''));
  return { report: report, aiErrorDetails: aiErrorDetails };
}

module.exports = { runCheck, AppError, AI_MESSAGES };
