'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { loadEnv } = require('./lib/env');
const { runCheck, AppError } = require('./lib/check');
const { DEFAULT_MODEL } = require('./lib/ai');

loadEnv(path.join(__dirname, '.env'));

const PORT = Number(process.env.PORT) || 3000;
const HOST = '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY = 10 * 1024;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(text);
}

function sendText(res, status, text, type) {
  res.writeHead(status, {
    'Content-Type': type || 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(text);
}

function readJsonBody(req) {
  return new Promise(function (resolve, reject) {
    let size = 0;
    const chunks = [];
    req.on('data', function (chunk) {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new AppError(413, 'Request is too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', function () {
      try {
        const text = Buffer.concat(chunks).toString('utf8') || '{}';
        resolve(JSON.parse(text));
      } catch (err) {
        reject(new AppError(400, 'Bad JSON body.'));
      }
    });
    req.on('error', function () {
      reject(new AppError(400, 'Could not read the request.'));
    });
  });
}

async function handleCheck(req, res) {
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    return sendJson(res, err.status || 400, { error: err.message });
  }
  if (!body || typeof body.url !== 'string' || !body.url.trim()) {
    return sendJson(res, 400, { error: 'Paste a GitHub project link first.' });
  }
  try {
    const result = await runCheck(body.url, {
      githubToken: process.env.GITHUB_TOKEN,
      geminiKey: process.env.GEMINI_API_KEY,
      geminiModel: process.env.GEMINI_MODEL || DEFAULT_MODEL,
    });
    if (result.aiErrorDetails) console.warn('[ai] ' + result.aiErrorDetails);
    return sendJson(res, 200, result.report);
  } catch (err) {
    if (err instanceof AppError) return sendJson(res, err.status, { error: err.message });
    console.error('Check failed:', err);
    return sendJson(res, 500, { error: 'Something went wrong while checking the project. Try again.' });
  }
}

function serveStatic(req, res, pathname) {
  let rel;
  try {
    rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.replace(/^\/+/, ''));
  } catch (err) {
    return sendText(res, 400, 'Bad request');
  }
  // Only plain files inside public/ — no hidden files, no traversal.
  if (rel.split(/[\\/]/).some(function (part) { return !part || part.charAt(0) === '.'; }) && rel !== 'index.html') {
    return sendText(res, 404, 'Not found');
  }
  const filePath = path.resolve(PUBLIC_DIR, rel);
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
    return sendText(res, 404, 'Not found');
  }
  fs.stat(filePath, function (err, stat) {
    if (err || !stat.isFile()) return sendText(res, 404, 'Not found');
    const type = TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': stat.size,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
  });
}

function createServer() {
  return http.createServer(async function (req, res) {
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch (err) {
      return sendText(res, 400, 'Bad request');
    }
    const pathname = url.pathname;

    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, ai: Boolean(process.env.GEMINI_API_KEY) });
    }

    if (pathname === '/api/check') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
      return handleCheck(req, res);
    }

    if (pathname.startsWith('/api/')) {
      return sendJson(res, 404, { error: 'Not found' });
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendText(res, 405, 'Method not allowed');
    }

    serveStatic(req, res, pathname);
  });
}

if (require.main === module) {
  createServer().listen(PORT, HOST, function () {
    console.log('README Check is running at http://localhost:' + PORT);
    if (!process.env.GEMINI_API_KEY) {
      console.log('No GEMINI_API_KEY found — AI checks are off, simple word rules will be used.');
    }
  });
}

module.exports = { createServer, HOST };
