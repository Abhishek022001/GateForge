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
});
