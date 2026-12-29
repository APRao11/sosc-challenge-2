'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createServer, HOST } = require('../server');

function request(port, path) {
  return new Promise(function (resolve, reject) {
    const req = http.request({ host: '127.0.0.1', port, path, method: 'GET' }, function (res) {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', function (chunk) { body += chunk; });
      res.on('end', function () { resolve({ status: res.statusCode, body }); });
    });
    req.on('error', reject);
    req.end();
  });
}

function withServer(fn) {
  return new Promise(function (resolve, reject) {
    const server = createServer();
    server.listen(0, '127.0.0.1', function () {
      Promise.resolve()
        .then(function () { return fn(server.address().port); })
        .then(function (value) { server.close(function () { resolve(value); }); }, function (err) {
          server.close(function () { reject(err); });
        });
    });
    server.on('error', reject);
  });
}

test('server binds to localhost only', () => {
  assert.equal(HOST, '127.0.0.1');
});

test('malformed percent-encoding returns 400 and does not crash the server', async () => {
  await withServer(async function (port) {
    const bad = await request(port, '/%');
    assert.equal(bad.status, 400);
    assert.equal(bad.body, 'Bad request');

    const bad2 = await request(port, '/%E0%A4%A');
    assert.equal(bad2.status, 400);

    // The process is still alive and serving normal requests.
    const health = await request(port, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(JSON.parse(health.body).ok, true);
  });
});

test('normal static files and traversal protection still work', async () => {
  await withServer(async function (port) {
    const home = await request(port, '/');
    assert.equal(home.status, 200);
    assert.match(home.body, /README Check/);

    const traversal = await request(port, '/..%2fserver.js');
    assert.equal(traversal.status, 404);

    const missing = await request(port, '/missing.css');
    assert.equal(missing.status, 404);
  });
});
