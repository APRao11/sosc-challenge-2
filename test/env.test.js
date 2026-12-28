'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseEnv, loadEnv } = require('../lib/env');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('parseEnv reads keys, skips comments and blank lines', () => {
  const env = parseEnv([
    '# comment',
    '',
    'GEMINI_API_KEY=abc123',
    'export PORT=4000',
    '  SPACED = value with spaces  ',
  ].join('\n'));
  assert.deepEqual(env, {
    GEMINI_API_KEY: 'abc123',
    PORT: '4000',
    SPACED: 'value with spaces',
  });
});

test('parseEnv handles quotes and inline comments', () => {
  const env = parseEnv([
    'A="quoted # not comment"',
    "B='single'",
    'C=value # trailing comment',
    'D=',
    'not a valid line',
    '1BAD=x',
  ].join('\n'));
  assert.deepEqual(env, {
    A: 'quoted # not comment',
    B: 'single',
    C: 'value',
    D: '',
  });
});

test('loadEnv sets missing vars, keeps existing env, and ignores missing files', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'readme-check-env-'));
  const file = path.join(dir, '.env');
  fs.writeFileSync(file, 'README_CHECK_TEST_KEY=fromfile\nREADME_CHECK_TEST_KEEP=fromfile\n');
  process.env.README_CHECK_TEST_KEEP = 'fromenv';
  delete process.env.README_CHECK_TEST_KEY;
  try {
    const loaded = loadEnv(file);
    assert.equal(loaded.README_CHECK_TEST_KEY, 'fromfile');
    assert.equal(process.env.README_CHECK_TEST_KEY, 'fromfile');
    assert.equal(process.env.README_CHECK_TEST_KEEP, 'fromenv');
    assert.deepEqual(loadEnv(path.join(dir, 'missing.env')), {});
  } finally {
    delete process.env.README_CHECK_TEST_KEY;
    delete process.env.README_CHECK_TEST_KEEP;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
