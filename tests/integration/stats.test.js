import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startTestServer, stopTestServer } from '../setup/testServer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SNAPSHOT_PATH = path.resolve(__dirname, '../../backend/data/analytics_snapshot.json');

function getSnapshotFingerprint() {
  if (!fs.existsSync(SNAPSHOT_PATH)) return null;
  const st = fs.statSync(SNAPSHOT_PATH);
  return { size: st.size, mtimeMs: st.mtimeMs };
}

describe('Analytics & Stats API', () => {
  let baseUrl;
  let initialSnapshot;
  const testSessionA = `test-sess-a-${Date.now()}`;
  const testSessionB = `test-sess-b-${Date.now()}`;

  before(async () => {
    initialSnapshot = getSnapshotFingerprint();
    baseUrl = await startTestServer();
  });

  after(async () => {
    await stopTestServer();
  });

  it('GET /api/stats should return platform statistics and visitor metrics with liveUsers >= 0', async () => {
    const res = await fetch(`${baseUrl}/api/stats?sessionId=${testSessionA}`);
    assert.equal(res.status, 200, 'HTTP status should be 200');

    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.data, 'data should exist');
    assert.ok(typeof body.data.totalQuestions === 'number');
    assert.ok(typeof body.data.subjectsCovered === 'number');
    assert.ok(typeof body.data.practiceModes === 'number');
    assert.ok(body.data.liveUsers >= 0, 'liveUsers should be non-negative');
    assert.ok(body.data.liveUsers >= 1, 'liveUsers should count active sessionA');
    assert.ok(body.data.peopleVisitedSoFar >= 1, 'peopleVisitedSoFar should be at least 1');
  });

  it('POST /api/stats/heartbeat should increment liveUsers and POST /api/stats/leave should decrement', async () => {
    const hbA = await fetch(`${baseUrl}/api/stats/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-session-id': testSessionA },
      body: JSON.stringify({ sessionId: testSessionA }),
    });
    assert.equal(hbA.status, 200);
    const bodyA = await hbA.json();
    assert.equal(bodyA.success, true);
    const countWithA = bodyA.data.liveUsers;
    assert.ok(countWithA >= 1);

    const hbB = await fetch(`${baseUrl}/api/stats/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-session-id': testSessionB },
      body: JSON.stringify({ sessionId: testSessionB }),
    });
    assert.equal(hbB.status, 200);
    const bodyB = await hbB.json();
    assert.equal(bodyB.data.liveUsers, countWithA + 1, 'Adding sessionB must increment liveUsers');

    const leaveB = await fetch(`${baseUrl}/api/stats/leave`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: testSessionB }),
    });
    assert.equal(leaveB.status, 200);
    assert.equal((await leaveB.json()).success, true);

    const leaveA = await fetch(`${baseUrl}/api/stats/leave`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: testSessionA }),
    });
    assert.equal(leaveA.status, 200);

    // Confirm bot check returns liveUsers === 0 after all sessions left (no fake floor of 1)
    const afterRes = await fetch(`${baseUrl}/api/stats`, {
      headers: { 'User-Agent': 'Googlebot/2.1 (+http://www.google.com/bot.html)' },
    });
    assert.equal(afterRes.status, 200);
    const afterBody = await afterRes.json();
    assert.equal(afterBody.data.liveUsers, 0, 'liveUsers should drop to 0 when all sessions leave');
  });

  it('should ignore bot user agents for liveUsers, uniqueVisitors, and totalVisits', async () => {
    const beforeRes = await fetch(`${baseUrl}/api/stats`, {
      headers: { 'User-Agent': 'UptimeRobot/2.0' },
    });
    const before = (await beforeRes.json()).data;

    const botRes = await fetch(`${baseUrl}/api/stats?sessionId=bot-sess-123`, {
      headers: {
        'User-Agent': 'Googlebot/2.1 (+http://www.google.com/bot.html)',
        'x-forwarded-for': '203.0.113.99',
      },
    });
    assert.equal(botRes.status, 200);
    const after = (await botRes.json()).data;

    assert.equal(after.uniqueVisitors, before.uniqueVisitors);
    assert.equal(after.totalVisits, before.totalVisits);
    assert.equal(after.liveUsers, before.liveUsers);
  });

  it('should not create or dirty analytics_snapshot.json during test mode', async () => {
    const { analyticsService } = await import('../../backend/src/server.js');
    analyticsService.saveSnapshot();
    analyticsService.scheduleSnapshot();
    const finalSnapshot = getSnapshotFingerprint();
    assert.deepEqual(finalSnapshot, initialSnapshot, 'analytics_snapshot.json must not be modified in test mode');
  });

  it('should keep liveUsers deduplicated across refreshes, ignore peeks/invalid IDs/prefetches, isolate NAT users, and set no-store', async () => {
    const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0';
    const ip = '198.51.100.42';
    const s1 = `refresh-user-1-${Date.now()}`;
    const s2 = `refresh-user-2-${Date.now()}`;

    // 1. Repeated refresh by same user with same sessionId -> liveUsers stays 1, visits unchanged
    let baseline = null;
    for (let i = 0; i < 4; i++) {
      const r = await fetch(`${baseUrl}/api/stats?sessionId=${s1}`, {
        headers: { 'User-Agent': ua, 'x-forwarded-for': ip },
      });
      assert.equal(r.status, 200);
      assert.match(r.headers.get('cache-control') || '', /no-store/i);
      const data = (await r.json()).data;
      if (!baseline) baseline = data;
      assert.equal(data.liveUsers, 1, `Refresh ${i + 1} must not inflate liveUsers`);
      assert.equal(data.totalVisits, baseline.totalVisits);
      assert.equal(data.uniqueVisitors, baseline.uniqueVisitors);
    }

    // 2. Peek without sessionId must NOT create a phantom ip_<hash> live session
    const peek = (await fetch(`${baseUrl}/api/stats`, {
      headers: { 'User-Agent': ua, 'x-forwarded-for': ip },
    }).then((r) => r.json())).data;
    assert.equal(peek.liveUsers, 1);

    // 3. Invalid session IDs, prefetch headers, and expanded bot UAs must NOT inflate liveUsers
    for (const badId of ['null', 'undefined', 'NaN', 'abc', 'bad$id!xyz']) {
      const r = (await fetch(`${baseUrl}/api/stats?sessionId=${encodeURIComponent(badId)}`, {
        headers: { 'User-Agent': ua, 'x-forwarded-for': ip },
      }).then((res) => res.json())).data;
      assert.equal(r.liveUsers, 1, `Invalid sessionId "${badId}" must be ignored`);
    }

    const prefetchRes = (await fetch(`${baseUrl}/api/stats?sessionId=prefetch-sess-9999`, {
      headers: { 'User-Agent': ua, 'x-forwarded-for': ip, 'sec-purpose': 'prefetch' },
    }).then((r) => r.json())).data;
    assert.equal(prefetchRes.liveUsers, 1);

    for (const botUa of ['curl/8.6.0', 'HeadlessChrome/131.0', 'Vercel/1.0', 'WhatsApp/2.24']) {
      const botRes = (await fetch(`${baseUrl}/api/stats?sessionId=bot-ua-test-${Date.now()}`, {
        headers: { 'User-Agent': botUa, 'x-forwarded-for': ip },
      }).then((r) => r.json())).data;
      assert.equal(botRes.liveUsers, 1, `Bot UA "${botUa}" must not inflate liveUsers`);
    }

    // 4. Shared NAT/Wi-Fi isolation: s1 leaves -> s2 stays live
    const hb2 = await fetch(`${baseUrl}/api/stats/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': ua, 'x-forwarded-for': ip },
      body: JSON.stringify({ sessionId: s2 }),
    });
    assert.match(hb2.headers.get('cache-control') || '', /no-store/i);
    assert.equal((await hb2.json()).data.liveUsers, 2);

    // Leave s1 via text/plain sendBeacon-style JSON payload
    const leave1 = await fetch(`${baseUrl}/api/stats/leave`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8', 'User-Agent': ua, 'x-forwarded-for': ip },
      body: JSON.stringify({ sessionId: s1 }),
    });
    assert.match(leave1.headers.get('cache-control') || '', /no-store/i);
    assert.equal(leave1.status, 200);

    const afterLeave1 = (await fetch(`${baseUrl}/api/stats`, {
      headers: { 'User-Agent': ua, 'x-forwarded-for': ip },
    }).then((r) => r.json())).data;
    assert.equal(afterLeave1.liveUsers, 1, 's2 on the same NAT IP+UA must stay live after s1 leaves');

    // Leave s2 via query-param fallback
    await fetch(`${baseUrl}/api/stats/leave?sessionId=${s2}`, { method: 'POST' });
    const afterAll = (await fetch(`${baseUrl}/api/stats`, {
      headers: { 'User-Agent': ua, 'x-forwarded-for': ip },
    }).then((r) => r.json())).data;
    assert.equal(afterAll.liveUsers, 0);
  });
});
