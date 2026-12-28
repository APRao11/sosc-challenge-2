'use strict';

const { SECTIONS } = require('./sections');
const { verifyQuote } = require('./verify');
const { pickIssuesByNumber, getGoodFirstIssues } = require('./similar');

const STATUSES = new Set(['found', 'unclear', 'missing']);

const FILE_TIPS = {
  contribute: "Many projects keep this in a separate CONTRIBUTING.md file. Check the repo files first — if it's there, you don't need to ask.",
  license: "Many projects keep this in a separate LICENSE file. Check the repo files first — if it's there, you don't need to ask.",
};

// Maps a section id to the kind of extra file that could answer it.
const DOC_KIND_FOR_SECTION = { contribute: 'contributing', license: 'license' };

function clean(v, max) {
  if (typeof v !== 'string') return '';
  const s = v.replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1).replace(/\s+$/, '') + '…' : s;
}

function buildReport(input) {
  const { repo, docs, issues, rules, ai, aiStatus, model } = input || {};
  const docKinds = new Set((docs || []).map(function (d) { return d && d.kind; }));
  const similarChecked = aiStatus === 'ok';
  const aiSimilar = (similarChecked && ai && ai.similarIssues && typeof ai.similarIssues === 'object')
    ? ai.similarIssues
    : {};

  const aiById = new Map();
  if (ai && Array.isArray(ai.sections)) {
    ai.sections.forEach(function (s) {
      if (s && typeof s.id === 'string' && STATUSES.has(s.status) && !aiById.has(s.id)) {
        aiById.set(s.id, s);
      }
    });
  }
  const ruleById = new Map();
  (rules || []).forEach(function (r) { if (r && r.id) ruleById.set(r.id, r); });

  const sections = SECTIONS.map(function (section) {
    const rule = ruleById.get(section.id) || { status: 'missing', quote: '', source: '', note: '' };
    const aiSec = aiById.get(section.id);

    let status = STATUSES.has(rule.status) ? rule.status : 'missing';
    let quote = clean(rule.quote, 240);
    let source = clean(rule.source, 80);
    let note = clean(rule.note, 500);
    let question = '';
    let aiQuoteRejected = false;
    let usedAI = false;

    if (aiSec) {
      const aiNote = clean(aiSec.note, 500);
      const aiQuestion = clean(aiSec.question, 600);
      if (aiSec.status === 'missing') {
        status = 'missing';
        quote = '';
        source = '';
        note = aiNote || note;
        question = aiQuestion;
        usedAI = true;
      } else {
        // "found" and "unclear" need a quote we can actually find in the files.
        const verified = verifyQuote(docs, aiSec.quote);
        if (verified) {
          status = aiSec.status;
          quote = verified.quote;
          source = verified.name;
          note = aiNote || note;
          question = aiSec.status === 'unclear' ? aiQuestion : '';
          usedAI = true;
        } else {
          // Do not trust a line that is not in the files: keep the rule result for this section.
          aiQuoteRejected = true;
        }
      }
    }

    if (status === 'found') question = '';
    if (status !== 'found' && !question) question = section.question;

    let fileTip = '';
    if (section.id === 'contribute' || section.id === 'license') {
      const neededKind = DOC_KIND_FOR_SECTION[section.id];
      if (!docKinds.has(neededKind) && status !== 'found') {
        fileTip = FILE_TIPS[section.id] || section.fileTip || '';
      }
    }

    // Similar questions come only from the AI's picks, and only if each issue
    // really exists in the issues we fetched. If the AI didn't pick any, the list is empty.
    const similarCheckedForSection = similarChecked && usedAI;
    let similar = [];
    if (similarCheckedForSection && status !== 'found') {
      const picked = Array.isArray(aiSimilar[section.id]) ? aiSimilar[section.id] : [];
      similar = pickIssuesByNumber(issues, picked, 3);
    }

    return {
      id: section.id,
      title: section.title,
      why: section.why,
      status: status,
      quote: quote,
      source: source,
      note: note,
      question: question,
      fileTip: fileTip,
      aiQuoteRejected: aiQuoteRejected,
      usedAI: usedAI,
      similarChecked: similarCheckedForSection,
      similar: similar,
    };
  });

  const counts = { found: 0, unclear: 0, missing: 0 };
  sections.forEach(function (s) { counts[s.status] += 1; });

  return {
    repo: repo || null,
    mode: aiStatus === 'ok' ? 'ai' : 'rules',
    aiStatus: aiStatus || 'disabled',
    model: aiStatus === 'ok' ? (model || '') : '',
    summary: ai && typeof ai.summary === 'string' ? clean(ai.summary, 800) : '',
    counts: counts,
    similarChecked: similarChecked,
    sections: sections,
    goodFirstIssues: getGoodFirstIssues(issues, 5),
  };
}

module.exports = { buildReport, FILE_TIPS, DOC_KIND_FOR_SECTION };
