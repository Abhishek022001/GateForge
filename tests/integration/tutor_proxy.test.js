import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import { Writable } from 'node:stream';
import { startTestServer, stopTestServer } from '../setup/testServer.js';

describe('AI Tutor Proxy Endpoints', () => {
  let baseUrl;
  let mockUpstream;
  let mockPort;
  let upstreamBehavior = { mode: 'ok' };
  let lastUpstreamReq = null;
  let origTutorUrl;
  let origForceProxy;

  before(async () => {
    origTutorUrl = process.env.TUTOR_SERVICE_URL;
    origForceProxy = process.env.TUTOR_FORCE_PROXY;

    mockUpstream = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const rawBody = Buffer.concat(chunks).toString('utf8');
        lastUpstreamReq = {
          method: req.method,
          url: req.url,
          headers: { ...req.headers },
          body: rawBody,
        };

        if (upstreamBehavior.mode === 'status') {
          res.writeHead(upstreamBehavior.statusCode, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ detail: 'upstream unavailable' }));
          return;
        }

        if (req.url.startsWith('/api/tutor/health')) {
          res.writeHead(200, {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': 'https://evil-upstream.example',
          });
          res.end(JSON.stringify({ status: 'ready', upstream: true }));
          return;
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          answer: 'Mock upstream AVL explanation',
          is_grounded: true,
          echoed_body: rawBody ? JSON.parse(rawBody) : null,
        }));
      });
    });

    await new Promise((resolve) => mockUpstream.listen(0, '127.0.0.1', resolve));
    mockPort = mockUpstream.address().port;

    process.env.TUTOR_SERVICE_URL = `http://127.0.0.1:${mockPort}`;
    process.env.TUTOR_FORCE_PROXY = 'true';
    baseUrl = await startTestServer();
  });

  after(async () => {
    if (origTutorUrl === undefined) delete process.env.TUTOR_SERVICE_URL;
    else process.env.TUTOR_SERVICE_URL = origTutorUrl;
    if (origForceProxy === undefined) delete process.env.TUTOR_FORCE_PROXY;
    else process.env.TUTOR_FORCE_PROXY = origForceProxy;

    if (mockUpstream && mockUpstream.listening) {
      mockUpstream.closeAllConnections?.();
      await new Promise((resolve) => mockUpstream.close(resolve));
    }
    await stopTestServer();
  });

  it('GET /api/tutor/health should passthrough 200 and strip upstream CORS override', async () => {
    upstreamBehavior = { mode: 'ok' };
    const res = await fetch(`${baseUrl}/api/tutor/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    const data = await res.json();
    assert.equal(data.status, 'ready');
    assert.equal(data.upstream, true);
  });

  it('POST /api/tutor/ask should passthrough 200 and strip Authorization and x-admin-api-key headers', async () => {
    upstreamBehavior = { mode: 'ok' };
    lastUpstreamReq = null;

    const res = await fetch(`${baseUrl}/api/tutor/ask`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer secret-user-token',
        'x-admin-api-key': 'super-secret-admin-key',
      },
      body: JSON.stringify({ query: 'What is an AVL tree?' }),
    });

    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.is_grounded, true);
    assert.equal(data.answer, 'Mock upstream AVL explanation');
    assert.ok(lastUpstreamReq);
    assert.equal(lastUpstreamReq.headers.authorization, undefined, 'Authorization header must be stripped');
    assert.equal(lastUpstreamReq.headers['x-admin-api-key'], undefined, 'x-admin-api-key header must be stripped');
    assert.deepEqual(data.echoed_body, { query: 'What is an AVL tree?' });
  });

  it('should forward pre-parsed POST /api/tutor/ask body to upstream via requestHandler', async () => {
    upstreamBehavior = { mode: 'ok' };
    lastUpstreamReq = null;
    const { requestHandler } = await import('../../backend/src/server.js');

    const req = new EventEmitter();
    req.method = 'POST';
    req.url = '/api/tutor/ask';
    req.headers = {
      host: 'gateforge.vercel.app',
      'content-type': 'application/json',
      authorization: 'Bearer should-not-forward',
      'x-admin-api-key': 'also-should-not-forward',
    };
    req.socket = { remoteAddress: '127.0.0.1' };
    req.readableEnded = true;
    req.body = { query: 'Pre-parsed AVL rotation query' };

    const chunks = [];
    let resolveDone;
    const done = new Promise((r) => { resolveDone = r; });
    const res = new Writable({
      write(chunk, _encoding, cb) {
        chunks.push(Buffer.from(chunk));
        cb();
      },
      final(cb) {
        res.headersSent = true;
        resolveDone({ statusCode: res.statusCode, body: Buffer.concat(chunks).toString('utf8') });
        cb();
      },
    });
    res.statusCode = 200;
    res.headers = {};
    res.headersSent = false;
    res.setHeader = function (k, v) { this.headers[k.toLowerCase()] = v; };
    res.writeHead = function (code, hdrs = {}) {
      this.statusCode = code;
      this.headersSent = true;
      for (const [k, v] of Object.entries(hdrs)) this.headers[k.toLowerCase()] = v;
    };
    const origEnd = res.end.bind(res);
    res.end = function (chunk, encoding, cb) {
      res.headersSent = true;
      return origEnd(chunk, encoding, cb);
    };

    await requestHandler(req, res);
    const out = await done;
    assert.equal(out.statusCode, 200);
    const json = JSON.parse(out.body);
    assert.deepEqual(json.echoed_body, { query: 'Pre-parsed AVL rotation query' });
    assert.equal(lastUpstreamReq.headers.authorization, undefined);
    assert.equal(lastUpstreamReq.headers['x-admin-api-key'], undefined);
  });

  it('should map upstream 502 and 503 responses to 503 TUTOR_SERVICE_WARMING_UP', async () => {
    for (const statusCode of [502, 503]) {
      upstreamBehavior = { mode: 'status', statusCode };
      const res = await fetch(`${baseUrl}/api/tutor/health`);
      assert.equal(res.status, 503, `Upstream ${statusCode} should map to 503`);
      const data = await res.json();
      assert.equal(data.success, false);
      assert.equal(data.code, 'TUTOR_SERVICE_WARMING_UP');
    }
  });

  it('should return 504 TUTOR_GATEWAY_TIMEOUT when upstream request times out', async () => {
    const origRequest = http.request;
    http.request = () => {
      const fakeReq = new EventEmitter();
      fakeReq.write = () => {};
      fakeReq.end = () => {
        process.nextTick(() => fakeReq.emit('timeout'));
      };
      fakeReq.destroy = () => {};
      return fakeReq;
    };

    try {
      const res = await fetch(`${baseUrl}/api/tutor/health`);
      assert.equal(res.status, 504);
      const data = await res.json();
      assert.equal(data.success, false);
      assert.equal(data.code, 'TUTOR_GATEWAY_TIMEOUT');
    } finally {
      http.request = origRequest;
    }
  });

  it('should return 503 TUTOR_SERVICE_OFFLINE when upstream port is unreachable', async () => {
    const deadServer = http.createServer();
    await new Promise((resolve) => deadServer.listen(0, '127.0.0.1', resolve));
    const deadPort = deadServer.address().port;
    await new Promise((resolve) => deadServer.close(resolve));

    const savedUrl = process.env.TUTOR_SERVICE_URL;
    process.env.TUTOR_SERVICE_URL = `http://127.0.0.1:${deadPort}`;
    try {
      const res = await fetch(`${baseUrl}/api/tutor/health`);
      assert.equal(res.status, 503);
      const data = await res.json();
      assert.equal(data.success, false);
      assert.equal(data.code, 'TUTOR_SERVICE_OFFLINE');
    } finally {
      process.env.TUTOR_SERVICE_URL = savedUrl;
    }
  });
});
