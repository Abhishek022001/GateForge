import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EventEmitter } from 'node:events';
import { Writable } from 'node:stream';
import { startTestServer, stopTestServer } from '../setup/testServer.js';
import { tutorService } from '../../backend/src/services/ai/tutor.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');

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

function createMockReqRes({
  method = 'GET',
  url = '/api/health',
  headers = {},
  body = undefined,
  preParsed = false,
  readableEnded = undefined,
}) {
  const req = new EventEmitter();
  req.method = method;
  req.url = url;
  req.headers = { host: 'gate-forge-eight.vercel.app', ...headers };
  req.socket = { remoteAddress: '127.0.0.1' };
  req.readableEnded = readableEnded !== undefined ? readableEnded : preParsed;
  if (preParsed) {
    req.body = body;
  } else {
    process.nextTick(() => {
      if (body !== undefined) {
        req.emit('data', Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)));
      }
      req.emit('end');
    });
  }

  const chunks = [];
  let resolveDone;
  const done = new Promise((resolve) => {
    resolveDone = resolve;
  });
  const res = new Writable({
    write(chunk, _encoding, cb) {
      chunks.push(Buffer.from(chunk));
      cb();
    },
    final(cb) {
      res.headersSent = true;
      resolveDone({
        statusCode: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      });
      cb();
    },
  });
  res.statusCode = 200;
  res.headers = {};
  res.headersSent = false;
  res.setHeader = function (k, v) {
    this.headers[k.toLowerCase()] = v;
  };
  res.writeHead = function (code, hdrs = {}) {
    this.statusCode = code;
    this.headersSent = true;
    for (const [k, v] of Object.entries(hdrs)) {
      this.headers[k.toLowerCase()] = v;
    }
  };
  const origEnd = res.end.bind(res);
  res.end = function (chunk, encoding, cb) {
    res.headersSent = true;
    return origEnd(chunk, encoding, cb);
  };

  return { req, res, done };
}

describe('Built-In BM25F RAG Tutor & Vercel Serverless Adapter', () => {
  let baseUrl;

  before(async () => {
    baseUrl = await startTestServer();
  });

  after(async () => {
    await stopTestServer();
  });

  describe('Deployment Config & Static Asset Parity', () => {
    it('frontend/vercel.json should have zero onrender.com references', () => {
      const content = fs.readFileSync(path.join(REPO_ROOT, 'frontend/vercel.json'), 'utf8');
      assert.equal(content.includes('onrender.com'), false, 'frontend/vercel.json must not point to onrender.com');
      const parsed = JSON.parse(content);
      assert.ok(Array.isArray(parsed.rewrites));
    });

    it('frontend/public/figures should contain 253 PNG figure assets', () => {
      const figDir = path.join(REPO_ROOT, 'frontend/public/figures');
      assert.equal(fs.existsSync(figDir), true, 'frontend/public/figures must exist');
      const pngs = fs.readdirSync(figDir).filter((f) => f.toLowerCase().endsWith('.png'));
      assert.equal(pngs.length, 253, `Expected 253 PNGs in frontend/public/figures, found ${pngs.length}`);
    });
  });

  describe('Built-in Node BM25F RAG Tutor Endpoints', () => {
    it('GET /api/tutor/health should report ready status with builtin-bm25f and chroma not-used', async () => {
      const res = await fetch(`${baseUrl}/api/tutor/health`);
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.status, 'ready');
      assert.ok(data.questions_indexed > 0, 'Expected indexed GATE questions > 0');
      assert.equal(data.retrieval_engine, 'builtin-bm25f');
      assert.equal(data.chroma_status, 'not-used');
    });

    it('GET /api/tutor/subjects should return sorted non-empty subjects array', async () => {
      const res = await fetch(`${baseUrl}/api/tutor/subjects`);
      assert.equal(res.status, 200);
      const subjects = await res.json();
      assert.ok(Array.isArray(subjects));
      assert.ok(subjects.length > 0);
      const sorted = [...subjects].sort();
      assert.deepEqual(subjects, sorted);
    });

    it('POST /api/tutor/ingest should re-index and return summary metrics', async () => {
      const res = await fetch(`${baseUrl}/api/tutor/ingest`, { method: 'POST' });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.ok(data.total_found > 0);
      assert.equal(data.total_in_collection, data.total_found);
    });

    it('POST /api/tutor/ask should reject empty/oversized queries and invalid top_k with HTTP 400', async () => {
      const emptyRes = await fetch(`${baseUrl}/api/tutor/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: '   ' }),
      });
      assert.equal(emptyRes.status, 400);
      assert.equal((await emptyRes.json()).code, 'INVALID_QUERY');

      const longRes = await fetch(`${baseUrl}/api/tutor/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: 'x'.repeat(1501) }),
      });
      assert.equal(longRes.status, 400);
      assert.equal((await longRes.json()).code, 'INVALID_QUERY');

      const badTopKRes = await fetch(`${baseUrl}/api/tutor/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: 'Dijkstra shortest path', top_k: 99 }),
      });
      assert.equal(badTopKRes.status, 400);
      assert.equal((await badTopKRes.json()).code, 'INVALID_TOP_K');
    });

    it('POST /api/tutor/ask should accept short CS acronyms like OS and C', async () => {
      for (const q of ['OS', 'C', 'DP']) {
        const res = await fetch(`${baseUrl}/api/tutor/ask`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: q }),
        });
        assert.equal(res.status, 200, `Expected 200 for short query "${q}"`);
        const data = await res.json();
        assert.equal(data.query, q);
      }
    });

    it('tutorService.retrieve should match relevant GATE CS concepts and compute bounded similarity', async () => {
      const { db } = await import('../../backend/src/server.js');
      const refs = tutorService.retrieve(db, 'Dijkstra shortest path graph algorithm', 3);
      assert.ok(Array.isArray(refs));
      assert.ok(refs.length > 0, 'Expected matches for Dijkstra shortest path');
      for (const ref of refs) {
        assert.ok(ref.similarity_score >= 0 && ref.similarity_score <= 1);
        assert.ok(ref.id);
        assert.ok(ref.question);
      }
    });

    it('tutorService.retrieve should return 0 hits for out-of-corpus trap queries', async () => {
      const { db } = await import('../../backend/src/server.js');
      const traps = [
        'React virtual DOM state management',
        'system design microservices load balancer',
        'how to train a dog with positive reinforcement',
        'quantum entanglement',
      ];
      for (const trap of traps) {
        const refs = tutorService.retrieve(db, trap, 3);
        assert.equal(
          refs.length,
          0,
          `Trap query "${trap}" unexpectedly matched ${refs.length} docs: ${refs.map((r) => r.id).join(', ')}`
        );
      }

      // Valid CS/programming queries that previously dropped or missed
      for (const q of ['C', 'recursion', 'O(n log n)', "2's complement"]) {
        const refs = tutorService.retrieve(db, q, 3);
        assert.ok(refs.length > 0, `Expected non-empty matches for "${q}"`);
      }
    });

    it('POST /api/tutor/ask offline mode should handle grounded and ungrounded queries accurately', async () => {
      await withEnv({ GROQ_API_KEY: '' }, async () => {
        const groundedRes = await fetch(`${baseUrl}/api/tutor/ask`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: 'Dijkstra shortest path graph algorithm' }),
        });
        assert.equal(groundedRes.status, 200);
        const grounded = await groundedRes.json();
        assert.equal(grounded.is_grounded, true);
        assert.equal(grounded.model_used, 'retrieval-offline');
        assert.ok(grounded.retrieved_references.length > 0);
        assert.ok(grounded.answer.includes('Offline AI Mode'));

        const ungroundedRes = await fetch(`${baseUrl}/api/tutor/ask`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: 'React virtual DOM state management' }),
        });
        assert.equal(ungroundedRes.status, 200);
        const ungrounded = await ungroundedRes.json();
        assert.equal(ungrounded.is_grounded, false);
        assert.equal(ungrounded.model_used, 'none');
        assert.equal(ungrounded.retrieved_references.length, 0);
        assert.ok(ungrounded.answer.includes('Corpus Notice'));
      });
    });

    it('POST /api/tutor/ask should return 503 TUTOR_LLM_UNAVAILABLE with redacted key and retrieved_references on Groq 429/500', async () => {
      const origFetch = globalThis.fetch;
      const secretKey = 'gsk_super_secret_qa_key_999888';

      await withEnv({ GROQ_API_KEY: secretKey }, async () => {
        // Intercept only Groq API calls so local fetch(`${baseUrl}/...`) still hits our test server
        globalThis.fetch = async (url, opts) => {
          if (String(url).includes('api.groq.com')) {
            return new Response(
              JSON.stringify({ error: { message: `Rate limited for key ${secretKey}` } }),
              { status: 429, headers: { 'content-type': 'application/json' } }
            );
          }
          return origFetch(url, opts);
        };

        try {
          const res429 = await origFetch(`${baseUrl}/api/tutor/ask`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: 'Dijkstra shortest path graph algorithm' }),
          });
          assert.equal(res429.status, 503);
          const raw429 = await res429.text();
          assert.equal(raw429.includes(secretKey), false, 'API key must be redacted from error response');
          const data429 = JSON.parse(raw429);
          assert.equal(data429.success, false);
          assert.equal(data429.code, 'TUTOR_LLM_UNAVAILABLE');
          assert.ok(Array.isArray(data429.retrieved_references) && data429.retrieved_references.length > 0);
        } finally {
          globalThis.fetch = origFetch;
        }

        globalThis.fetch = async (url, opts) => {
          if (String(url).includes('api.groq.com')) {
            return new Response(
              JSON.stringify({ error: { message: `Internal error for ${secretKey}` } }),
              { status: 500, headers: { 'content-type': 'application/json' } }
            );
          }
          return origFetch(url, opts);
        };

        try {
          const res500 = await origFetch(`${baseUrl}/api/tutor/ask`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: 'Dijkstra shortest path graph algorithm' }),
          });
          assert.equal(res500.status, 503);
          const raw500 = await res500.text();
          assert.equal(raw500.includes(secretKey), false, 'API key must be redacted on 500 fallback');
          const data500 = JSON.parse(raw500);
          assert.equal(data500.code, 'TUTOR_LLM_UNAVAILABLE');
          assert.ok(Array.isArray(data500.retrieved_references) && data500.retrieved_references.length > 0);
        } finally {
          globalThis.fetch = origFetch;
        }
      });
    });

    it('db.update() should increment db.version and refresh BM25F index automatically', async () => {
      const { db } = await import('../../backend/src/server.js');
      const targetId = 'gate-cs-ds-001';
      const original = db.findById(targetId);
      assert.ok(original);

      const sentinel = 'zxqvbm25frefreshsentinel';
      const prevVersion = db.version;
      const prevCount = db.count();

      try {
        tutorService.ensureIndex(db);
        assert.equal(tutorService.retrieve(db, sentinel, 3).length, 0);

        db.update(targetId, { question: `${original.question} ${sentinel}` });
        assert.equal(db.count(), prevCount, 'In-place update must keep count unchanged');
        assert.ok(db.version > prevVersion, 'db.version must increment on update');

        const hits = tutorService.retrieve(db, sentinel, 3);
        assert.ok(hits.some((h) => h.id === targetId), 'BM25F index must refresh via db.version');
      } finally {
        db.update(targetId, original);
        tutorService.buildIndex(db);
      }
    });
  });

  describe('Vercel Serverless Entrypoint (api/index.js)', () => {
    it('should block demo login when VERCEL=1 and allow when ALLOW_DEMO_LOGIN=true', async () => {
      const { default: vercelHandler } = await import('../../api/index.js');

      await withEnv({ VERCEL: '1', ALLOW_DEMO_LOGIN: undefined }, async () => {
        const blockedMock = createMockReqRes({
          method: 'POST',
          url: '/api/auth/google',
          headers: { 'content-type': 'application/json' },
          body: { isDemo: true, customUsername: 'BlockedVercelUser' },
          preParsed: true,
        });
        await vercelHandler(blockedMock.req, blockedMock.res);
        const out = await blockedMock.done;
        assert.equal(out.statusCode, 403);
        assert.equal(JSON.parse(out.body).code, 'DEMO_LOGIN_DISABLED');
      });

      await withEnv({ VERCEL: '1', ALLOW_DEMO_LOGIN: 'true' }, async () => {
        const allowedMock = createMockReqRes({
          method: 'POST',
          url: '/api/auth/google',
          headers: { 'content-type': 'application/json' },
          body: { isDemo: true, customUsername: 'VercelZeroCostUser' },
          preParsed: true,
        });
        await vercelHandler(allowedMock.req, allowedMock.res);
        const out = await allowedMock.done;
        assert.equal(out.statusCode, 200);
        const json = JSON.parse(out.body);
        assert.equal(json.success, true);
        assert.equal(json.user.name, 'VercelZeroCostUser');
        assert.match(json.user.email, /^demo-[0-9a-f]+@demo\.gateforge\.local$/);

        // PATCH /api/auth/profile via api/index.js
        const patchMock = createMockReqRes({
          method: 'PATCH',
          url: '/api/auth/profile',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${json.token}`,
          },
          body: { name: 'PatchedViaVercel' },
          preParsed: true,
        });
        await vercelHandler(patchMock.req, patchMock.res);
        const patchOut = await patchMock.done;
        assert.equal(patchOut.statusCode, 200);
        assert.equal(JSON.parse(patchOut.body).user.name, 'PatchedViaVercel');
      });
    });

    it('should handle pre-parsed body matrix (string, Buffer, without readableEnded, oversized >2MB -> 413)', async () => {
      const { default: vercelHandler } = await import('../../api/index.js');

      await withEnv({ VERCEL: '1', ALLOW_DEMO_LOGIN: 'true' }, async () => {
        // string pre-parsed body
        const strMock = createMockReqRes({
          method: 'POST',
          url: '/api/auth/google',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ isDemo: true, customUsername: 'StringBodyUser' }),
          preParsed: true,
        });
        await vercelHandler(strMock.req, strMock.res);
        const strOut = await strMock.done;
        assert.equal(strOut.statusCode, 200);
        assert.equal(JSON.parse(strOut.body).user.name, 'StringBodyUser');

        // Buffer pre-parsed body
        const bufMock = createMockReqRes({
          method: 'POST',
          url: '/api/auth/google',
          headers: { 'content-type': 'application/json' },
          body: Buffer.from(JSON.stringify({ isDemo: true, customUsername: 'BufferBodyUser' }), 'utf8'),
          preParsed: true,
        });
        await vercelHandler(bufMock.req, bufMock.res);
        const bufOut = await bufMock.done;
        assert.equal(bufOut.statusCode, 200);
        assert.equal(JSON.parse(bufOut.body).user.name, 'BufferBodyUser');

        // Object pre-parsed body WITHOUT readableEnded=true
        const noEndMock = createMockReqRes({
          method: 'POST',
          url: '/api/auth/google',
          headers: { 'content-type': 'application/json' },
          body: { isDemo: true, customUsername: 'NoReadableEnd' },
          preParsed: true,
          readableEnded: false,
        });
        await vercelHandler(noEndMock.req, noEndMock.res);
        const noEndOut = await noEndMock.done;
        assert.equal(noEndOut.statusCode, 200);
        assert.equal(JSON.parse(noEndOut.body).user.name, 'NoReadableEnd');

        // Oversized >2MB pre-parsed string, Buffer, and object -> 413
        const bigStr = JSON.stringify({ data: 'x'.repeat(2.2 * 1024 * 1024) });
        for (const payload of [bigStr, Buffer.from(bigStr, 'utf8'), { data: 'y'.repeat(2.2 * 1024 * 1024) }]) {
          const bigMock = createMockReqRes({
            method: 'POST',
            url: '/api/tutor/ask',
            headers: { 'content-type': 'application/json' },
            body: payload,
            preParsed: true,
            readableEnded: false,
          });
          await vercelHandler(bigMock.req, bigMock.res);
          const bigOut = await bigMock.done;
          assert.equal(bigOut.statusCode, 413, 'Oversized pre-parsed body must return 413');
          assert.equal(JSON.parse(bigOut.body).code, 'PAYLOAD_TOO_LARGE');
        }
      });
    });

    it('should serve GET and HEAD static figures via api/index.js and 404 on missing figure', async () => {
      const { default: vercelHandler } = await import('../../api/index.js');
      const backendFigsDir = path.join(REPO_ROOT, 'backend/public/figures');
      const samplePng = fs.readdirSync(backendFigsDir).find((f) => f.toLowerCase().endsWith('.png'));
      assert.ok(samplePng, 'Expected at least one PNG in backend/public/figures');

      const getMock = createMockReqRes({ method: 'GET', url: `/figures/${samplePng}` });
      await vercelHandler(getMock.req, getMock.res);
      const getOut = await getMock.done;
      assert.equal(getOut.statusCode, 200);
      assert.equal(getOut.headers['content-type'], 'image/png');
      assert.ok(getOut.body.length > 0);

      const headMock = createMockReqRes({ method: 'HEAD', url: `/figures/${samplePng}` });
      await vercelHandler(headMock.req, headMock.res);
      const headOut = await headMock.done;
      assert.equal(headOut.statusCode, 200);
      assert.equal(headOut.headers['content-type'], 'image/png');
      assert.equal(headOut.body.length, 0);

      const missMock = createMockReqRes({ method: 'GET', url: '/figures/does-not-exist-qa.png' });
      await vercelHandler(missMock.req, missMock.res);
      const missOut = await missMock.done;
      assert.equal(missOut.statusCode, 404);
    });
  });
});
