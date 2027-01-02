import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, stopTestServer } from '../setup/testServer.js';

describe('Questions Bank & Answer Evaluation API', () => {
  let baseUrl;

  before(async () => {
    baseUrl = await startTestServer();
  });

  after(async () => {
    await stopTestServer();
  });

  it('GET /api/questions should return question list with pagination and answer sanitization', async () => {
    const res = await fetch(`${baseUrl}/api/questions?page=1&limit=10`);
    assert.equal(res.status, 200, 'HTTP status should be 200');

    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(Array.isArray(body.data), 'data should be an array of questions');
    assert.ok(body.data.length > 0, 'data array should not be empty');
    assert.ok(body.pagination, 'pagination metadata should exist');
    assert.equal(body.pagination.page, 1);
    assert.equal(body.pagination.limit, 10);

    // Security & Anti-Cheat: Answers should NOT be revealed in the general question bank
    const firstQ = body.data[0];
    assert.equal(firstQ.correctAnswer, undefined, 'correctAnswer should not be leaked in public list');
    assert.equal(firstQ.explanation, undefined, 'explanation should not be leaked in public list');
  });

  it('GET /api/questions?subject=Algorithms should filter by subject', async () => {
    const res = await fetch(`${baseUrl}/api/questions?subject=Algorithms`);
    assert.equal(res.status, 200);

    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.data.length > 0);
    for (const q of body.data) {
      assert.equal(q.subject.toLowerCase(), 'algorithms');
    }
  });

  it('GET /api/questions/:id should return single question by ID', async () => {
    const res = await fetch(`${baseUrl}/api/questions/gate-cs-ds-001`);
    assert.equal(res.status, 200);

    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.data.id, 'gate-cs-ds-001');
    assert.ok(body.data.question);
    assert.ok(Array.isArray(body.data.options));
  });

  it('POST /api/questions/:id/answer should evaluate MCQ correctly', async () => {
    // Test Correct Answer 'B'
    const correctRes = await fetch(`${baseUrl}/api/questions/gate-cs-ds-001/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answer: 'B' }),
    });
    assert.equal(correctRes.status, 200);
    const correctBody = await correctRes.json();
    assert.equal(correctBody.success, true);
    assert.equal(correctBody.data.isCorrect, true, 'MCQ answer B should be marked correct');
    assert.equal(correctBody.data.correctAnswer, 'B');
    assert.ok(correctBody.data.explanation, 'Explanation should be returned upon answer submission');

    // Test Incorrect Answer 'C'
    const incorrectRes = await fetch(`${baseUrl}/api/questions/gate-cs-ds-001/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answer: 'C' }),
    });
    assert.equal(incorrectRes.status, 200);
    const incorrectBody = await incorrectRes.json();
    assert.equal(incorrectBody.data.isCorrect, false, 'MCQ answer C should be marked incorrect');
  });

  it('POST /api/questions/:id/answer should evaluate MSQ multiple-choice options', async () => {
    // Full match ["A", "B", "C"]
    const fullRes = await fetch(`${baseUrl}/api/questions/gate-cs-toc-msq-009/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answer: ['A', 'B', 'C'] }),
    });
    const fullBody = await fullRes.json();
    assert.equal(fullBody.data.isCorrect, true, 'Full MSQ selection should be correct');

    // Partial match ["A", "B"] (GATE rule: MSQ requires ALL correct options)
    const partialRes = await fetch(`${baseUrl}/api/questions/gate-cs-toc-msq-009/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answer: ['A', 'B'] }),
    });
    const partialBody = await partialRes.json();
    assert.equal(partialBody.data.isCorrect, false, 'Partial MSQ selection should be incorrect');
  });

  it('POST /api/questions/:id/answer should evaluate NAT numerical answers', async () => {
    // Exact NAT match (gate-cs-ds-nat-012, answer: 9)
    const exactRes = await fetch(`${baseUrl}/api/questions/gate-cs-ds-nat-012/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answer: '9' }),
    });
    const exactBody = await exactRes.json();
    assert.equal(exactBody.data.isCorrect, true);

    // NAT match for gate-cs-coa-nat-013 (Expected: 5)
    const correctRes = await fetch(`${baseUrl}/api/questions/gate-cs-coa-nat-013/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answer: '5' }),
    });
    const correctBody = await correctRes.json();
    assert.equal(correctBody.data.isCorrect, true, 'Correct numeric value should be true');

    // NAT wrong answer (provided: 2.5)
    const wrongRes = await fetch(`${baseUrl}/api/questions/gate-cs-coa-nat-013/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answer: '2.5' }),
    });
    const wrongBody = await wrongRes.json();
    assert.equal(wrongBody.data.isCorrect, false, 'Incorrect numeric value should be false');
  });

  it('should preserve corpus integrity fixes (2023 shift, curated IDs, q48, q27 alt keys, q65 cleanup, DBMS alias)', async () => {
    // 1. Curated & official 2024 Q16 must be distinct (no ID overwrite collision)
    const [official16, curated16] = await Promise.all([
      fetch(`${baseUrl}/api/questions/gate-2024-cs-q16`).then((r) => r.json()),
      fetch(`${baseUrl}/api/questions/gate-curated-cs-q16`).then((r) => r.json()),
    ]);
    assert.equal(official16.success, true);
    assert.equal(curated16.success, true);
    assert.notEqual(official16.data.question, curated16.data.question);

    // 2. gate-curated-cs-q48 grades 2 as correct and 3 as incorrect
    const [q48Right, q48Wrong] = await Promise.all([
      fetch(`${baseUrl}/api/questions/gate-curated-cs-q48/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer: '2' }),
      }).then((r) => r.json()),
      fetch(`${baseUrl}/api/questions/gate-curated-cs-q48/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer: '3' }),
      }).then((r) => r.json()),
    ]);
    assert.equal(q48Right.data.isCorrect, true);
    assert.equal(q48Wrong.data.isCorrect, false);

    // 3. Re-synced gate-2023-cs-q27 accepts both official keys (['A','C','D'] and ['C','D']) and strips alt key publicly
    const q27List = await fetch(`${baseUrl}/api/questions?search=starvation&limit=20`).then((r) => r.json());
    const q27Row = q27List.data.find((q) => q.id === 'gate-2023-cs-q27');
    assert.ok(q27Row, 'Expected gate-2023-cs-q27 in public listing');
    assert.equal(q27Row.alternateCorrectAnswers, undefined, 'alternateCorrectAnswers must not leak publicly');

    for (const [ans, expected] of [
      [['A', 'C', 'D'], true],
      [['C', 'D'], true],
      [['B', 'C', 'D'], false],
    ]) {
      const r = await fetch(`${baseUrl}/api/questions/gate-2023-cs-q27/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer: ans }),
      }).then((res) => res.json());
      assert.equal(r.data.isCorrect, expected, `q27 answer ${JSON.stringify(ans)} expected ${expected}`);
    }

    // 4. Re-synced gate-2023-cs-q35 (ANSI-C funcp) = 7 and q65 (forwarding table) = 3 with no broken image
    const q35Ans = await fetch(`${baseUrl}/api/questions/gate-2023-cs-q35/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answer: '7' }),
    }).then((r) => r.json());
    assert.equal(q35Ans.data.isCorrect, true);

    const q65 = await fetch(`${baseUrl}/api/questions/gate-2023-cs-q65`).then((r) => r.json());
    assert.equal(q65.data.imageUrl, undefined);
    const q65Ans = await fetch(`${baseUrl}/api/questions/gate-2023-cs-q65/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answer: '3' }),
    }).then((r) => r.json());
    assert.equal(q65Ans.data.isCorrect, true);

    // 5. gate-2022-cs-q65 has no appended official answer-key dump
    const q22_65 = await fetch(`${baseUrl}/api/questions/gate-2022-cs-q65`).then((r) => r.json());
    assert.equal(q22_65.data.question.includes('Key/Range'), false);
    assert.equal(q22_65.data.question.includes('Q. No. Session'), false);

    // 6. Canonical DBMS filter accepts both 'DBMS' and 'Databases' identically
    const [dbmsRes, databasesRes] = await Promise.all([
      fetch(`${baseUrl}/api/questions?subject=DBMS&limit=100`).then((r) => r.json()),
      fetch(`${baseUrl}/api/questions?subject=Databases&limit=100`).then((r) => r.json()),
    ]);
    assert.equal(dbmsRes.pagination.total, databasesRes.pagination.total);
    assert.ok(dbmsRes.pagination.total > 0);
  });
});
