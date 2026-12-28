'use strict';

const fs = require('node:fs');

// Tiny .env parser: KEY=value lines, # comments, optional quotes, optional "export ".
function parseEnv(text) {
  const out = {};
  String(text || '').split(/\r?\n/).forEach(function (line) {
    let t = line.trim();
    if (!t || t.charAt(0) === '#') return;
    if (t.indexOf('export ') === 0) t = t.slice(7).trim();
    const eq = t.indexOf('=');
    if (eq <= 0) return;
    const key = t.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return;
    let value = t.slice(eq + 1).trim();
    const quoted =
      value.length >= 2 &&
      ((value.charAt(0) === '"' && value.charAt(value.length - 1) === '"') ||
        (value.charAt(0) === "'" && value.charAt(value.length - 1) === "'"));
    if (quoted) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, '').trim();
    }
    out[key] = value;
  });
  return out;
}

// Load a .env file into process.env without overriding variables that are already set.
function loadEnv(filePath) {
  let text;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return {};
    throw err;
  }
  const parsed = parseEnv(text);
  Object.keys(parsed).forEach(function (key) {
    if (process.env[key] === undefined) process.env[key] = parsed[key];
  });
  return parsed;
}

module.exports = { parseEnv, loadEnv };
