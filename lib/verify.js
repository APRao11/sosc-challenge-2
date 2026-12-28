'use strict';

// Checks that a quote the AI shows really exists in the files we fetched.
// If it isn't there, the caller must not trust that answer.

const MAX_QUOTE = 240;

function normalizeSpaces(s) {
  return String(s == null ? '' : s)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// Same text with markdown/HTML decoration removed, so a quote copied without
// "##" or "**" or backticks still matches the real line.
function plainText(s) {
  return String(s == null ? '' : s)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/[`*_~#>|]/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function stripWrapping(s) {
  let out = s;
  let changed = true;
  while (changed && out.length >= 2) {
    changed = false;
    const a = out.charAt(0);
    const b = out.charAt(out.length - 1);
    if ((a === '"' && b === '"') || (a === "'" && b === "'") || (a === '`' && b === '`') || (a === '“' && b === '”')) {
      out = out.slice(1, -1).trim();
      changed = true;
    }
  }
  return out;
}

function cleanQuote(q) {
  let s = String(q == null ? '' : q).trim();
  s = stripWrapping(s);
  s = s.replace(/\s+/g, ' ').trim();
  if (s.length > MAX_QUOTE) s = s.slice(0, MAX_QUOTE - 1).replace(/\s+$/, '') + '…';
  return s;
}

function matchesExactLine(content, target) {
  const plainTarget = normalizeSpaces(plainText(target));
  return String(content).split(/\r?\n/).some(function (line) {
    return normalizeSpaces(line) === normalizeSpaces(target) ||
      normalizeSpaces(plainText(line)) === plainTarget;
  });
}

// Returns { name, kind, quote } for the first file that contains the quote, else null.
function verifyQuote(docs, quote) {
  const cleaned = cleanQuote(quote);
  let target = cleaned.replace(/(?:…|\.\.\.)$/, '').trim();
  target = stripWrapping(target);
  if (!target) return null;

  const targets = [normalizeSpaces(target), normalizeSpaces(plainText(target))].filter(Boolean);
  if (!targets.length) return null;
  const longEnough = targets.some(function (t) { return t.length >= 4; });

  for (const doc of docs || []) {
    if (!doc || typeof doc.content !== 'string') continue;
    const raw = normalizeSpaces(doc.content);
    const plain = normalizeSpaces(plainText(doc.content));
    if (longEnough) {
      const found = targets.some(function (t) {
        return t.length >= 4 && (raw.includes(t) || plain.includes(t));
      });
      if (found) return { name: doc.name || 'file', kind: doc.kind || '', quote: cleaned };
    } else if (matchesExactLine(doc.content, target)) {
      return { name: doc.name || 'file', kind: doc.kind || '', quote: cleaned };
    }
  }
  return null;
}

module.exports = { verifyQuote, cleanQuote, normalizeSpaces, plainText };
