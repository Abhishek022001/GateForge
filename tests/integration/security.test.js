import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startTestServer, stopTestServer } from '../setup/testServer.js';

function withEnv(overrides, fn) {
  const prev = {};
  for (const [k, v] of Object.entries(overrides)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const [k, v] of Object.entries(prev)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    });
}

function sendChunkedRequest(baseUrl, path, { method = 'POST', headers = {}, chunks = [] }) {
  const url = new URL(path, baseUrl);
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method,
        headers: {
          'Transfer-Encoding': 'chunked',
          ...headers,
        },
      },
      (res) => {
        const resChunks = [];
        res.on('data', (c) => resChunks.push(c));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(resChunks).toString('utf8'),
          });
        });
      }
    );
    req.on('error', (err) => {
      // Server may intentionally close socket after sending 413
      reject(err);
    });
    for (const chunk of chunks) {
      req.write(chunk);
    }
    req.end();
  });
}

describe('Security & Request Hardening', () => {
  let baseUrl;

  before(async () => {
    baseUrl = await startTestServer();
  });

  after(async () => {
    await stopTestServer();
  });

  it('OPTIONS preflight should include PATCH in Allow-Methods and x-admin-api-key in Allow-Headers', async () => {
    const res = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://gateforge.vercel.app',
        'Access-Control-Request-Method': 'PATCH',
        'Access-Control-Request-Headers': 'Content-Type, Authorization, x-admin-api-key',
      },
    });

    assert.equal(res.status, 204, 'Preflight status should be 204');
    assert.ok(res.headers.get('access-control-allow-origin'), 'CORS origin header should be present');

    const methods = (res.headers.get('access-control-allow-methods') || '').toUpperCase();
    assert.ok(methods.includes('PATCH'), `Expected PATCH in Access-Control-Allow-Methods, got "${methods}"`);
    assert.ok(methods.includes('POST'));

    const allowedHeaders = (res.headers.get('access-control-allow-headers') || '').toLowerCase();
    assert.ok(allowedHeaders.includes('x-admin-api-key'), `Expected x-admin-api-key in Allow-Headers, got "${allowedHeaders}"`);
    assert.ok(allowedHeaders.includes('authorization'));
    assert.ok(allowedHeaders.includes('x-session-id'));
  });

  it('Oversized request body with Content-Length should be rejected with HTTP 413', async () => {
    const largeString = 'x'.repeat(2.2 * 1024 * 1024);
    const res = await fetch(`${baseUrl}/api/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: largeString }),
    });

    assert.equal(res.status, 413, 'Oversized body should return HTTP 413');
    const body = await res.json();
    assert.equal(body.code, 'PAYLOAD_TOO_LARGE');
  });

  it('Chunked oversized request body (>2MB, no Content-Length) should be rejected with HTTP 413', async () => {
    const chunk = Buffer.alloc(512 * 1024, 'a');
    const chunks = [Buffer.from('{"data":"'), chunk, chunk, chunk, chunk, chunk, Buffer.from('"}')];
    const res = await sendChunkedRequest(baseUrl, '/api/questions', {
      headers: { 'Content-Type': 'application/json' },
      chunks,
    });

    assert.equal(res.statusCode, 413, 'Chunked oversized body must return 413');
    assert.equal(JSON.parse(res.body).code, 'PAYLOAD_TOO_LARGE');
  });

  it('Multi-byte UTF-8 characters split across chunks should parse without corruption', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isDemo: true, customUsername: 'Utf8Init' }),
    });
    const loginData = await loginRes.json();
    assert.equal(loginRes.status, 200);

    const expectedName = 'Ω_λ_GATE';
    const fullBuf = Buffer.from(JSON.stringify({ name: expectedName }), 'utf8');
    // Split right inside the 2-byte UTF-8 sequence for Ω (0xCE 0xA9)
    const omegaIdx = fullBuf.indexOf(0xce);
    assert.ok(omegaIdx > 0, 'Expected UTF-8 lead byte 0xCE for Ω');
    const part1 = fullBuf.subarray(0, omegaIdx + 1);
    const part2 = fullBuf.subarray(omegaIdx + 1);

    const patchRes = await sendChunkedRequest(baseUrl, '/api/auth/profile', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginData.token}`,
      },
      chunks: [part1, part2],
    });

    assert.equal(patchRes.statusCode, 200);
    const patchData = JSON.parse(patchRes.body);
    assert.equal(patchData.user.name, expectedName, 'Split multi-byte UTF-8 must be preserved cleanly');
  });

  it('Invalid JSON syntax should return HTTP 400 Bad Request', async () => {
    const res = await fetch(`${baseUrl}/api/questions/gate-cs-ds-001/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{ malformed json syntax here',
    });

    assert.equal(res.status, 400, 'Malformed JSON should return HTTP 400');
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.code, 'INVALID_JSON');
  });

  it('Malformed URI %E0%A4%A should return HTTP 400 INVALID_URI without crashing', async () => {
    const res1 = await fetch(`${baseUrl}/api/questions/%E0%A4%A`);
    assert.equal(res1.status, 400);
    assert.equal((await res1.json()).code, 'INVALID_URI');

    const res2 = await fetch(`${baseUrl}/figures/%E0%A4%A`);
    assert.equal(res2.status, 400);
    assert.equal((await res2.json()).code, 'INVALID_URI');
  });

  it('Path traversal on practice session endpoint should return 400 INVALID_SESSION_ID', async () => {
    const res = await fetch(`${baseUrl}/api/ai/practice/session/..%2f..%2fpackage`);
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.code, 'INVALID_SESSION_ID');
  });

  it('ADMIN_API_KEY should gate production mutations (/api/seed, /api/tutor/ingest, /api/questions)', async () => {
    const endpoints = ['/api/seed', '/api/tutor/ingest', '/api/questions'];

    // Without ADMIN_API_KEY configured in prod -> 403 ENDPOINT_DISABLED_IN_PRODUCTION
    await withEnv({ NODE_ENV: 'production', ADMIN_API_KEY: '' }, async () => {
      for (const ep of endpoints) {
        const res = await fetch(`${baseUrl}${ep}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        assert.equal(res.status, 403, `Expected 403 for ${ep} without ADMIN_API_KEY in prod`);
        assert.equal((await res.json()).code, 'ENDPOINT_DISABLED_IN_PRODUCTION');
      }
    });

    // With ADMIN_API_KEY configured in prod -> missing/wrong key gets 401, valid key passes guard
    await withEnv({ NODE_ENV: 'production', ADMIN_API_KEY: 'test-admin-secret-key' }, async () => {
      for (const ep of endpoints) {
        const noKeyRes = await fetch(`${baseUrl}${ep}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        assert.equal(noKeyRes.status, 401, `Expected 401 for ${ep} without header`);
        assert.equal((await noKeyRes.json()).code, 'UNAUTHORIZED');

        const badKeyRes = await fetch(`${baseUrl}${ep}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-admin-api-key': 'wrong-key',
          },
          body: JSON.stringify({}),
        });
        assert.equal(badKeyRes.status, 401, `Expected 401 for ${ep} with wrong key`);
      }

      const validIngest = await fetch(`${baseUrl}/api/tutor/ingest`, {
        method: 'POST',
        headers: { 'x-admin-api-key': 'test-admin-secret-key' },
      });
      assert.equal(validIngest.status, 200);

      const validCreate = await fetch(`${baseUrl}/api/questions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-api-key': 'test-admin-secret-key',
        },
        body: JSON.stringify({}),
      });
      assert.equal(validCreate.status, 400, 'Valid admin key should pass auth guard to validator (400)');
    });
  });

  it('x-test-client-ip header should be ignored outside test mode for rate limiting', async () => {
    const fixedIp = '198.51.100.77';
    await withEnv({ NODE_ENV: 'production' }, async () => {
      let lastStatus = 0;
      for (let i = 0; i < 21; i++) {
        const res = await fetch(`${baseUrl}/api/tutor/ask`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': fixedIp,
            'x-test-client-ip': `10.0.0.${i}`,
          },
          body: JSON.stringify({ query: '   ' }), // 400 validation, hits rate limiter first
        });
        lastStatus = res.status;
        if (i < 20) {
          assert.equal(res.status, 400, `Request ${i + 1} should not yet be rate-limited`);
        }
      }
      assert.equal(lastStatus, 429, '21st request with rotating x-test-client-ip must hit 429 in prod');
    });
  });
});
