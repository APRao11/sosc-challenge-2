'use strict';

// Rule-based checker. Used when AI is off or fails.
// Three states: found / unclear / missing. It looks at headings, commands and
// links first, and only falls back to bare word mentions as "unclear".

const { SECTIONS } = require('./sections');

const MIN_WORDS = 5;
const MAX_QUOTE = 220;

/* ---------- text helpers ---------- */

function splitLines(text) {
  return String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
}

const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;

function headingOf(line) {
  const m = line.match(HEADING_RE);
  if (!m) return null;
  return { level: m[1].length, text: m[2] };
}

function stripMd(s) {
  return String(s)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/[`*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function wordCount(s) {
  return s.split(/\s+/).filter(function (w) { return /[A-Za-z]/.test(w); }).length;
}

function shorten(s, max) {
  s = String(s || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
  if (s.length <= max) return s;
  return s.slice(0, max - 1).replace(/\s+$/, '') + '…';
}

// Turn underlined headings ("Title\n=====" / "Usage\n-----") into "# Title" so they are recognised.
function normalizeLines(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const cur = lines[i];
    const next = i + 1 < lines.length ? lines[i + 1] : '';
    if (cur.trim() && /^=+\s*$/.test(next) && !headingOf(cur)) {
      out.push('# ' + cur.trim());
      i++;
      continue;
    }
    // "---" underlines: skip list items, tables, badges, HTML, headings and YAML-ish lines.
    if (/^-{2,}\s*$/.test(next) &&
        cur.trim() && cur.trim().length <= 100 && !headingOf(cur) &&
        !/^\s*(?:[-*+]\s|\d+[.)]\s|[#>|`]|!\[|\[!\[|<)/.test(cur) &&
        cur.indexOf(':') === -1 && cur.indexOf('|') === -1) {
      out.push('## ' + cur.trim());
      i++;
      continue;
    }
    out.push(cur);
  }
  return out;
}

function isFillerLine(line) {
  const t = line.trim();
  if (!t) return true;
  if (/^!\[/.test(t) || /^\[!\[/.test(t)) return true;
  if (/^-{3,}$/.test(t) || /^\*{3,}$/.test(t) || /^_{3,}$/.test(t)) return true;
  if (/^<\/?(p|div|h[1-6]|center|a|img|br|picture|source|details|summary)\b/i.test(t)) return true;
  if (/^<!--.*-->$/.test(t)) return true;
  return false;
}

// If the README starts with YAML front matter ("--- ... ---"), return the index after it.
function frontMatterEnd(lines) {
  let first = 0;
  while (first < lines.length && !lines[first].trim()) first++;
  if (first >= lines.length || lines[first].trim() !== '---') return 0;
  for (let j = first + 1; j < lines.length; j++) {
    if (/^(?:---|\.\.\.)\s*$/.test(lines[j])) return j + 1;
  }
  return 0;
}

const COMMANDISH_RE = /\b(?:npm (?:start|run|install|i|ci)|yarn (?:start|dev|install|add)|pnpm (?:start|dev|install|add)|pip3? install|git clone|docker (?:run|build|pull)|cargo (?:run|build|install)|go (?:run|get|install)|brew install|make install|composer install|bundle install|apt(?:-get)? install)\b/i;

// Returns info if the line is a plain descriptive sentence, else null.
function proseOf(line, opts) {
  let raw = line.trim();
  if (!raw) return null;
  if (HEADING_RE.test(raw)) return null;
  if (/^([-*+]\s|\d+[.)]\s)/.test(raw)) return null;
  if (/^\|/.test(raw)) return null;
  if (/^```/.test(raw) || /^~~~/.test(raw)) return null;
  if (/^>/.test(raw)) {
    // Blockquotes are usually notes, but a "> Tagline" right under the title is often the description.
    if (!(opts && opts.allowQuote)) return null;
    raw = raw.replace(/^>\s?/, '').trim();
    if (!raw) return null;
  }
  if (/^!\[|^\[!\[/.test(raw)) return null;
  const clean = stripMd(raw);
  if (!clean) return null;
  if (/^(https?:\/\/|www\.)\S+$/i.test(clean)) return null;
  if (/^<\/?[a-z]/i.test(raw) && wordCount(clean) < MIN_WORDS) return null;
  if (/^(run|install|clone|download|type|execute)\s+(npm|pip3?|yarn|pnpm|git|brew|this|the)\b/i.test(clean)) return null;
  if (COMMANDISH_RE.test(clean)) return null;
  const wc = wordCount(clean);
  if (wc < MIN_WORDS) return null;
  const letters = (clean.match(/[A-Za-z]/g) || []).length;
  const nonSpace = clean.replace(/\s/g, '').length;
  if (nonSpace === 0 || letters / nonSpace < 0.5) return null;
  return { clean: clean, words: wc };
}

function collectProse(lines, start, opts) {
  let i = start;
  while (i < lines.length && isFillerLine(lines[i])) i++;
  if (i >= lines.length) return null;
  const first = proseOf(lines[i], opts);
  if (!first) return null;
  const parts = [first];
  let total = first.words;
  i++;
  while (i < lines.length) {
    if (!lines[i].trim()) break;
    const p = proseOf(lines[i], opts);
    if (!p) break;
    parts.push(p);
    total += p.words;
    i++;
  }
  return {
    text: parts.map(function (p) { return p.clean; }).join(' '),
    words: total,
  };
}

const ABOUT_HEADING_RE = /^(about|description|overview|introduction|intro|summary)\b|^what (is|does) (this|it|\w+)|^what'?s (this|it)\b/i;

const OTHER_SECTION_RE = /^(install(ation|ing)?|setup|set[- ]?up|getting started|quick ?start|requirements|prerequisites|dependencies|usage|use|using|how to|run|running|example|examples|demo|contribut|license|licence|credits|acknowledg|changelog|roadmap|faq|support|help|tests?|testing|build|deploy|configuration|config|api|screenshots?|features|contents|table of contents|docs|documentation|status|badges)\b/i;

function findAbout(lines) {
  let i, h, block;
  const quoteOk = { allowQuote: true };

  // 1) An "About / Description / Overview / What is this" style heading.
  for (i = 0; i < lines.length; i++) {
    h = headingOf(lines[i]);
    if (h && ABOUT_HEADING_RE.test(stripMd(h.text))) {
      block = collectProse(lines, i + 1, quoteOk);
      if (block && block.words >= MIN_WORDS) return { evidence: block.text };
    }
  }

  // Find the first real line (skip front matter, blank lines and badges).
  i = frontMatterEnd(lines);
  while (i < lines.length && isFillerLine(lines[i])) i++;
  if (i >= lines.length) return null;

  // 2) The README starts with plain text, no heading above it.
  if (!headingOf(lines[i])) {
    block = collectProse(lines, i, quoteOk);
    if (block && block.words >= MIN_WORDS) return { evidence: block.text };
    return null;
  }

  // 3) A descriptive paragraph right under the title heading.
  h = headingOf(lines[i]);
  const title = stripMd(h.text);
  if (isDocumentTitle(lines, i, h) || !OTHER_SECTION_RE.test(title)) {
    block = collectProse(lines, i + 1, quoteOk);
    if (block && block.words >= MIN_WORDS) return { evidence: block.text };
  }
  return null;
}

/* ---------- heading / line matchers ---------- */

// The big level-1 heading at the very top of the README is the project title,
// not a section heading (so a project called "Demo" doesn't count as a Demo section).
function isDocumentTitle(lines, i, h) {
  if (h.level !== 1) return false;
  for (let j = 0; j < i; j++) {
    if (!isFillerLine(lines[j])) return false;
  }
  return true;
}

function findHeadingWithContent(lines, re, skipRe) {
  for (let i = 0; i < lines.length; i++) {
    const h = headingOf(lines[i]);
    if (!h) continue;
    if (isDocumentTitle(lines, i, h)) continue;
    const title = stripMd(h.text);
    if (skipRe && skipRe.test(title)) continue;
    if (!re.test(title)) continue;
    let firstContent = '';
    for (let j = i + 1; j < lines.length; j++) {
      if (headingOf(lines[j])) break;
      if (lines[j].trim()) { firstContent = lines[j].trim(); break; }
    }
    return { line: lines[i].trim(), firstContent: firstContent, hasContent: Boolean(firstContent) };
  }
  return null;
}

function findLineMatch(lines, re) {
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t && re.test(t)) return { line: t };
  }
  return null;
}

// For weak "it's mentioned somewhere" fallbacks: ignore headings, code fences,
// code lines and HTML, so a word inside code ("function setup() {") doesn't count.
function findWeakMatch(lines, re) {
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (/^(?:```|~~~)/.test(t)) {
      inFence = !inFence;
      continue;
    }
    if (inFence || !t) continue;
    if (headingOf(lines[i])) continue;
    if (/^(?:function|def|class|const|let|var|import|from|#include|public|private|static|async)\b/.test(t)) continue;
    if (/[{}]/.test(t) || /=>/.test(t)) continue;
    if (/^</.test(t)) continue;
    if (re.test(t)) return { line: t };
  }
  return null;
}

// First line of a file that actually says something (not a heading, fence or divider).
function findMeaningfulLine(lines) {
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t) continue;
    if (headingOf(lines[i])) continue;
    if (/^```/.test(t) || /^~~~/.test(t)) continue;
    if (/^(?:[-*_]{3,})$/.test(t)) continue;
    if (/^<!--.*-->$/.test(t)) continue;
    return t;
  }
  return '';
}

const INSTALL_HEAD_RE = /^(install(ation|ing)?|setup|set[- ]?up|getting started|quick ?start|requirements|prerequisites|before you (start|begin|install)|dependencies|build(ing)?|build from source|from source)\b/i;
const INSTALL_CMD_RE = /\b(?:npm (?:install|i|ci)\b|yarn (?:add|install)\b|pnpm (?:add|install)\b|bun (?:add|install)\b|pip3? install\b|python3? -m pip install\b|pipenv install\b|poetry install\b|uv (?:add|sync|pip install)\b|brew install\b|git clone\b|cargo (?:install|build)\b|go (?:get|install)\b|composer (?:install|require)\b|gem install\b|bundle install\b|apt(?:-get)? install\b|docker (?:pull|build)\b|dotnet add\b|mvn install\b|gradle build\b|make install\b|conda install\b|choco install\b|winget install\b|scoop install\b)/i;

const RUN_HEAD_RE = /^(usage|use|using|how to (?:use|run|start)\b|run(?:ning)?\b|examples?\b|example usage|basic usage|demo\b|try it|start(?:ing)?\b)/i;
const RUN_SKIP_RE = /\btests?\b|\btesting\b/i;
const RUN_CMD_RE = /^(?:\$\s*)?(?:sudo\s+)?(?:npm (?:start|run)\b|yarn (?:start|dev|run)\b|pnpm (?:start|dev|run)\b|bun (?:start|run)\b|python3? (?:-\w+ )?[\w./\\-]+\.py\b|python3? -m \S+|node \S+|deno (?:run|task)\b|go run\b|cargo run\b|docker[ -]compose up\b|docker run\b|dotnet run\b|flask run\b|uvicorn \S+|rails (?:s|server|c)\b|bundle exec \S+|make(?:\s+\S+)?\s*$|\.\/\S+|(?:ba)?sh \S+|code \.)/;

function findRunCommand(lines) {
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t || t.length > 140) continue;
    if (RUN_SKIP_RE.test(t)) continue;
    if (RUN_CMD_RE.test(t) && !/[.!?]$/.test(t)) return { line: t };
  }
  return null;
}

const CONTRIBUTE_HEAD_RE = /^(contribut\w*|how to (?:contribute|help)|help (?:us|out)|get involved|join us)\b/i;
const CONTRIBUTE_STRONG_RE = /\bpull requests?\b|\bprs? are welcome\b|\bgood first issues?\b|hacktoberfest|CONTRIBUTING\.(?:md|rst|txt)\b|\bhow to contribute\b|\bcontribut(?:e|ing|ion) (?:guide|guidelines|steps|instructions|docs)\b|\bcontributions (?:are )?welcome\b|\bwant to contribute\b|\bto contribute\b/i;
const CONTRIBUTE_WEAK_RE = /contribut|\bfork (?:the|this|our|my) (?:repo|repository|project)\b|\bfork it\b/i;

const HELP_HEAD_RE = /^(help|support|questions?|faq|contact|community|troubleshoot\w*|getting (?:help|support)|need help|where to (?:ask|get help))\b/i;
const HELP_STRONG_RE = /\b(?:open|file|create|raise|submit|report|ask)\b[^.\n]{0,30}\b(?:issue|question|bug|problem)\b|\bissue tracker\b|\bdiscussions?\b|\bdiscord\b|\bslack\b|\bgitter\b|\btelegram\b|\bmatrix\b|\birc\b|\bstack ?overflow\b|\bmailing list\b|\bforum\b|\bsupport (?:channel|forum|group|team|discord|server|email|page|section)\b|\bcontact (?:us|me|the|maintainers?|support)\b|\bget help\b|\bneed help\b|\bwhere to (?:ask|get help)\b|\breport (?:a|an) (?:bug|issue|problem)\b|\bfaq\b|\bemail us\b|\bchat with us\b/i;
const HELP_WEAK_RE = /\b(?:help|support|questions?|issue|issues|contact|feedback|bug)\b/i;

const LICENSE_NAME_RE = /\b(?:MIT|Apache(?:[- ]2\.0)?|GNU (?:AFFERO |LESSER )?GENERAL PUBLIC LICENSE|GPL(?:v?[23](?:\.0)?)?|LGPL|AGPL|BSD(?:[- ][23][- ]Clause)?|MPL(?:[- ]2\.0)?|Mozilla Public License|ISC|Unlicense|CC[- ]BY(?:[- ]SA)?|Creative Commons|public domain)\b/i;
const LICENSE_WEAK_NAME_RE = /^(?:MIT|Apache[- ]2\.0|GPL[- ]?[23](?:\.0)?|BSD[- ][23][- ]Clause|MPL[- ]2\.0|ISC|Unlicense|CC[- ]BY(?:[- ]SA)?)$/i;
const LICENSE_ABSENT_RE = /\b(?:not|never)\s+(?:yet\s+)?licen[cs]ed\b|\bno\s+licen[cs]e\b|\bwithout\s+(?:a\s+)?licen[cs]e\b|\bunlicensed\b|\blicen[cs]e\s+(?:is\s+)?(?:not\s+(?:yet\s+)?(?:added|chosen|decided|set)|pending|tbd|todo)\b/i;

/* ---------- per-section rules ---------- */

function result(status, quote, source, note) {
  return { status: status, quote: quote || '', source: source || '', note: note || '' };
}

function ruleAbout(ctx) {
  if (!ctx.readme) return result('missing', '', '', 'No README file was found in this project.');
  const hit = findAbout(ctx.readmeLines);
  if (hit) return result('found', shorten(hit.evidence, MAX_QUOTE), ctx.readme.name, '');
  return result('missing', '', '', 'No short description of the project was found near the top of the README.');
}

function ruleInstall(ctx) {
  if (!ctx.readme) return result('missing', '', '', 'No README file was found in this project.');
  const heading = findHeadingWithContent(ctx.readmeLines, INSTALL_HEAD_RE);
  if (heading) {
    if (heading.hasContent) return result('found', shorten(heading.line, MAX_QUOTE), ctx.readme.name, '');
    return result('unclear', shorten(heading.line, MAX_QUOTE), ctx.readme.name, 'There is an install heading, but no steps or commands under it.');
  }
  const cmd = findLineMatch(ctx.readmeLines, INSTALL_CMD_RE);
  if (cmd) return result('found', shorten(cmd.line, MAX_QUOTE), ctx.readme.name, '');
  const weak = findWeakMatch(ctx.readmeLines, /\b(?:install(?:ation|ing|s)?|set ?up|requirements?|prerequisites?)\b/i);
  if (weak) return result('unclear', shorten(weak.line, MAX_QUOTE), ctx.readme.name, 'Install is mentioned, but there are no clear install steps or commands.');
  return result('missing', '', '', 'No install steps or install commands were found.');
}

function ruleRun(ctx) {
  if (!ctx.readme) return result('missing', '', '', 'No README file was found in this project.');
  const heading = findHeadingWithContent(ctx.readmeLines, RUN_HEAD_RE, RUN_SKIP_RE);
  if (heading) {
    if (heading.hasContent) return result('found', shorten(heading.line, MAX_QUOTE), ctx.readme.name, '');
    return result('unclear', shorten(heading.line, MAX_QUOTE), ctx.readme.name, 'There is a usage heading, but no example or steps under it.');
  }
  const cmd = findRunCommand(ctx.readmeLines);
  if (cmd) return result('found', shorten(cmd.line, MAX_QUOTE), ctx.readme.name, '');
  const weak = findWeakMatch(ctx.readmeLines, /\b(?:how to (?:use|run|start)|run it|start the app|usage example|example usage|basic usage|usage instructions?|get(?:ting)? started)\b/i);
  if (weak) return result('unclear', shorten(weak.line, MAX_QUOTE), ctx.readme.name, 'Usage is mentioned, but there is no clear command or example to run it.');
  return result('missing', '', '', 'No way to run or use the project was found.');
}

function ruleContribute(ctx) {
  if (ctx.contributing) {
    const meaningful = findMeaningfulLine(splitLines(ctx.contributing.content));
    if (meaningful) return result('found', shorten(meaningful, MAX_QUOTE), ctx.contributing.name, '');
  }
  if (ctx.readme) {
    const heading = findHeadingWithContent(ctx.readmeLines, CONTRIBUTE_HEAD_RE);
    if (heading) {
      if (heading.hasContent) return result('found', shorten(heading.line, MAX_QUOTE), ctx.readme.name, '');
      return result('unclear', shorten(heading.line, MAX_QUOTE), ctx.readme.name, 'There is a contributing heading, but no steps on how to help.');
    }
    const strong = findLineMatch(ctx.readmeLines, CONTRIBUTE_STRONG_RE);
    if (strong) return result('found', shorten(strong.line, MAX_QUOTE), ctx.readme.name, '');
    const weak = findWeakMatch(ctx.readmeLines, CONTRIBUTE_WEAK_RE);
    if (weak) return result('unclear', shorten(weak.line, MAX_QUOTE), ctx.readme.name, 'Contributing is mentioned, but there are no steps on how to send a fix or idea.');
  }
  return result('missing', '', '', 'No contributing steps were found.');
}

function ruleHelp(ctx) {
  if (ctx.readme) {
    const heading = findHeadingWithContent(ctx.readmeLines, HELP_HEAD_RE);
    if (heading) {
      if (heading.hasContent) return result('found', shorten(heading.line, MAX_QUOTE), ctx.readme.name, '');
      return result('unclear', shorten(heading.line, MAX_QUOTE), ctx.readme.name, 'There is a help heading, but it does not say where to ask.');
    }
    const strong = findLineMatch(ctx.readmeLines, HELP_STRONG_RE);
    if (strong) return result('found', shorten(strong.line, MAX_QUOTE), ctx.readme.name, '');
    const weak = findWeakMatch(ctx.readmeLines, HELP_WEAK_RE);
    if (weak) return result('unclear', shorten(weak.line, MAX_QUOTE), ctx.readme.name, "Help is mentioned, but it doesn't clearly say where to ask.");
  }
  return result('missing', '', '', 'No place to ask questions or get help was found.');
}

function ruleLicense(ctx) {
  if (ctx.license) {
    const lines = splitLines(ctx.license.content);
    const named = findLineMatch(lines, LICENSE_NAME_RE);
    const quote = (named && named.line) || findMeaningfulLine(lines) || ctx.license.name;
    return result('found', shorten(quote, MAX_QUOTE), ctx.license.name, '');
  }
  if (ctx.readme) {
    const heading = findHeadingWithContent(ctx.readmeLines, /^licen[cs]e\b/i);
    if (heading) {
      if (heading.hasContent) {
        const content = heading.firstContent || '';
        if (LICENSE_ABSENT_RE.test(content)) {
          return result('unclear', shorten(content, MAX_QUOTE), ctx.readme.name, 'The README says the project is not licensed yet.');
        }
        const quote = content || heading.line;
        return result('found', shorten(quote, MAX_QUOTE), ctx.readme.name, '');
      }
      return result('unclear', shorten(heading.line, MAX_QUOTE), ctx.readme.name, 'There is a license heading, but it does not say which license.');
    }
    for (let i = 0; i < ctx.readmeLines.length; i++) {
      const t = ctx.readmeLines[i].trim();
      if (!t) continue;
      if (/\blicen[cs]e[ds]?\b/i.test(t) && LICENSE_NAME_RE.test(t)) {
        return result('found', shorten(t, MAX_QUOTE), ctx.readme.name, '');
      }
    }
    const pointer = findLineMatch(ctx.readmeLines, /\bsee\b[^.\n]*\blicen[cs]e\b|\blicen[cs]e\b[^.\n]*\b(?:file|below)\b/i);
    if (pointer) return result('unclear', shorten(pointer.line, MAX_QUOTE), ctx.readme.name, 'The README points to a license, but no LICENSE file was found.');
    const weakName = ctx.readmeLines.map(function (l) { return l.trim(); }).find(function (l) { return l && LICENSE_WEAK_NAME_RE.test(l); });
    if (weakName) return result('unclear', shorten(weakName, MAX_QUOTE), ctx.readme.name, "A license name is mentioned, but it's not clear if that's the project license.");
    const weak = findLineMatch(ctx.readmeLines, /\blicen[cs]e[ds]?\b/i);
    if (weak) return result('unclear', shorten(weak.line, MAX_QUOTE), ctx.readme.name, "A license is mentioned, but it doesn't say which license applies.");
  }
  return result('missing', '', '', 'No license was found in the README or a LICENSE file.');
}

const RULES = {
  about: ruleAbout,
  install: ruleInstall,
  run: ruleRun,
  contribute: ruleContribute,
  help: ruleHelp,
  license: ruleLicense,
};

function checkWithRules(docs) {
  const list = Array.isArray(docs) ? docs : [];
  const readme = list.find(function (d) { return d && d.kind === 'readme'; }) || null;
  const contributing = list.find(function (d) { return d && d.kind === 'contributing'; }) || null;
  const license = list.find(function (d) { return d && d.kind === 'license'; }) || null;
  const ctx = {
    readme: readme,
    contributing: contributing,
    license: license,
    readmeLines: readme ? normalizeLines(splitLines(readme.content)) : [],
  };
  return SECTIONS.map(function (section) {
    const r = RULES[section.id](ctx);
    return {
      id: section.id,
      status: r.status,
      quote: r.quote,
      source: r.source,
      note: r.note,
    };
  });
}

module.exports = {
  checkWithRules,
  findAbout,
  proseOf,
  normalizeLines,
  splitLines,
  findHeadingWithContent,
  shorten,
  MIN_WORDS,
};
