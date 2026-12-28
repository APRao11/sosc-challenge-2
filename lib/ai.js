'use strict';

const { SECTIONS } = require('./sections');

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const AI_TIMEOUT_MS = 30000;
const MAX_DOC_CHARS = 30000;

const SYSTEM_PROMPT = `You check whether an open-source project's README is ready for a beginner.
Use ONLY the files given in the message. Do not use outside knowledge about the project.
Be strict and practical: a beginner should be able to act on what you mark "found".`;

const SECTION_GUIDE = `Check these 6 sections (use the exact ids):
1. id "about" — What it does: a short, plain description of what the project is and who it is for. It needs at least 5 words and must really describe the project (not an install command or a list of features).
2. id "install" — Install steps: how to install it and anything needed first (like Python or Node). Install commands such as "npm install" count.
3. id "run" — How to run / use it: how to start or use the project, ideally with an example. A section about running tests is NOT this.
4. id "contribute" — How to contribute: how someone can send a fix or an idea (pull requests, issues, a CONTRIBUTING file). Just saying "contributors" in a credits list does NOT count.
5. id "help" — Where to get help: where to ask questions or report a problem (issues, discussions, chat, email, etc.). A sentence like "it helps with maths" does NOT count.
6. id "license" — License: which license applies, from the README or shown by a LICENSE file.`;

const OUTPUT_RULES = `For each section decide:
- "found": the files clearly answer this for a beginner, with enough detail to act on.
- "unclear": something is mentioned, but it is too thin, vague or incomplete for a beginner to act on.
- "missing": nothing about this is in the files.

Rules for the answer:
- "quote": for "found" and "unclear" ONLY, copy the exact words from the files, word for word. Never write a line that is not in the files. Keep it short (one line or one sentence). Use an empty string for "missing".
- "source": the name of the file the quote came from (for example "README.md", "CONTRIBUTING.md", "LICENSE"). Empty string for "missing".
- "note": one or two simple sentences explaining your decision. For "found": what it says. For "unclear": what is unclear. For "missing": what is missing. Use simple words.
- "question": for "unclear" or "missing" only: one short, polite question a beginner can copy and ask the owners. Make it specific to this project. Empty string for "found".
- "summary": 2 or 3 very simple sentences explaining what this project is and who it is for, based only on the files. If the files don't make it clear, say that. Use simple words.
- Include all 6 section ids, once each.

Return ONLY valid JSON in this shape:
{"summary":"...","sections":[{"id":"about","status":"found|unclear|missing","quote":"...","source":"...","note":"...","question":"..."}]}`;

function buildPrompt(options) {
  const { docs, repo } = options || {};
  const list = Array.isArray(docs) ? docs : [];
  let text = '';
  if (repo && repo.fullName) {
    text += 'GitHub project: ' + repo.fullName + (repo.description ? ' — ' + repo.description : '') + '\n\n';
  }
  if (!list.length) {
    text += '(No README, CONTRIBUTING or LICENSE file was found.)\n\n';
  } else {
    list.forEach(function (doc) {
      const content = String(doc.content || '').slice(0, MAX_DOC_CHARS).trim();
      text += '=== FILE: ' + doc.name + ' (kind: ' + doc.kind + ') ===\n' + content + '\n=== END FILE ===\n\n';
    });
  }
  text += SECTION_GUIDE + '\n\n' + OUTPUT_RULES;
  return text;
}

function extractText(data) {
  if (!data || typeof data !== 'object') return '';
  const candidates = Array.isArray(data.candidates) ? data.candidates : [];
  const first = candidates[0];
  if (!first) return '';
  const parts = first.content && Array.isArray(first.content.parts) ? first.content.parts : [];
  return parts.map(function (p) { return (p && typeof p.text === 'string') ? p.text : ''; }).join('');
}

function parseAIJson(text) {
  if (typeof text !== 'string') throw new Error('Empty AI answer.');
  let t = text.trim();
  const fence = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) t = fence[1].trim();
  try {
    return JSON.parse(t);
  } catch (err) {
    const start = t.indexOf('{');
    const end = t.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(t.slice(start, end + 1));
      } catch (err2) {
        // fall through
      }
    }
    throw new Error('AI answer was not valid JSON.');
  }
}

function str(v, max) {
  if (typeof v !== 'string') return '';
  const s = v.replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1).replace(/\s+$/, '') + '…' : s;
}

const VALID_STATUS = new Set(['found', 'unclear', 'missing']);
const VALID_IDS = new Set(SECTIONS.map(function (s) { return s.id; }));

function normalizeAIResult(obj) {
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.sections)) return null;
  const sections = [];
  const seen = new Set();
  obj.sections.forEach(function (raw) {
    if (!raw || typeof raw !== 'object') return;
    const id = typeof raw.id === 'string' ? raw.id.trim().toLowerCase() : '';
    const status = typeof raw.status === 'string' ? raw.status.trim().toLowerCase() : '';
    if (!VALID_IDS.has(id) || !VALID_STATUS.has(status) || seen.has(id)) return;
    seen.add(id);
    sections.push({
      id: id,
      status: status,
      quote: str(raw.quote, 400),
      source: str(raw.source, 120),
      note: str(raw.note, 500),
      question: str(raw.question, 600),
    });
  });
  if (!sections.length) return null;
  return { summary: str(obj.summary, 800), sections: sections };
}

async function checkWithAI(options) {
  const { docs, repo, apiKey, model = DEFAULT_MODEL, fetchImpl = fetch, timeoutMs = AI_TIMEOUT_MS } = options || {};
  if (!apiKey) throw new Error('Missing Gemini API key.');

  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(model) + ':generateContent';
  const requestBody = {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{ role: 'user', parts: [{ text: buildPrompt({ docs: docs, repo: repo }) }] }],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
    },
  };

  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, timeoutMs);
  let res;
  let raw;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });
    raw = await res.text();
  } catch (err) {
    if (err && err.name === 'AbortError') throw new Error('Gemini request timed out.');
    throw new Error('Could not reach Gemini.');
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    let detail = '';
    try {
      const j = JSON.parse(raw);
      detail = (j && j.error && j.error.message) || '';
    } catch (err) {
      // ignore unreadable error body
    }
    const apiErr = new Error('Gemini API error (' + res.status + ')' + (detail ? ': ' + String(detail).slice(0, 200) : ''));
    apiErr.status = res.status;
    throw apiErr;
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    throw new Error('Gemini returned an unexpected response.');
  }
  if (data && data.promptFeedback && data.promptFeedback.blockReason) {
    throw new Error('Gemini blocked the request (' + data.promptFeedback.blockReason + ').');
  }
  const text = extractText(data);
  if (!text) throw new Error('Gemini returned an empty answer.');

  const normalized = normalizeAIResult(parseAIJson(text));
  if (!normalized) throw new Error('Gemini answer was not in the expected shape.');
  return normalized;
}

module.exports = {
  DEFAULT_MODEL,
  SYSTEM_PROMPT,
  SECTION_GUIDE,
  buildPrompt,
  parseAIJson,
  normalizeAIResult,
  extractText,
  checkWithAI,
};
