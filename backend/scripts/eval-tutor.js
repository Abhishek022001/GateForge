/**
 * Hermetic RAG Retrieval Evaluation Harness
 * Usage:
 *   node backend/scripts/eval-tutor.js
 *   node backend/scripts/eval-tutor.js --json
 *   node backend/scripts/eval-tutor.js --allow-missing
 *   node backend/scripts/eval-tutor.js --eval evals/gateforge_eval_v1.json
 *
 * Guarantees zero HTTP port binding, zero MongoDB connections, zero network calls.
 */

// Must be set before dynamically importing server.js / ai.config.js so ESM import hoisting
// cannot load .env or auto-listen on a port.
process.env.NODE_ENV = 'test';
process.env.DISABLE_AUTO_LISTEN = 'true';
delete process.env.GROQ_API_KEY;
delete process.env.MONGODB_URI;

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');

function parseArgs(argv) {
  const args = {
    evalPath: path.join(repoRoot, 'evals', 'gateforge_eval_v1.json'),
    json: false,
    allowMissing: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--json') {
      args.json = true;
    } else if (token === '--allow-missing') {
      args.allowMissing = true;
    } else if (token === '--eval' && argv[i + 1]) {
      args.evalPath = path.resolve(process.cwd(), argv[i + 1]);
      i++;
    } else if (token.startsWith('--eval=')) {
      args.evalPath = path.resolve(process.cwd(), token.slice('--eval='.length));
    }
  }
  return args;
}

function pct(num, denom) {
  if (!denom) return 'N/A';
  return `${((num / denom) * 100).toFixed(1)}%`;
}

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function round4(n) {
  return Math.round(n * 10000) / 10000;
}

function formatRefs(refs) {
  if (!refs.length) return '(none)';
  return refs.slice(0, 3).map((r) => `${r.id}(${r.similarity_score.toFixed(2)})`).join(', ');
}

function padRight(str, width) {
  const s = String(str);
  return s.length >= width ? s : s + ' '.repeat(width - s.length);
}

function padLeft(str, width) {
  const s = String(str);
  return s.length >= width ? s : ' '.repeat(width - s.length) + s;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!fs.existsSync(args.evalPath)) {
    console.error(`[Eval] Eval file not found: ${args.evalPath}`);
    process.exitCode = 1;
    return;
  }

  let evalItems;
  try {
    evalItems = JSON.parse(fs.readFileSync(args.evalPath, 'utf8'));
  } catch (err) {
    console.error(`[Eval] Failed to parse eval JSON (${args.evalPath}): ${err.message}`);
    process.exitCode = 1;
    return;
  }

  if (!Array.isArray(evalItems) || evalItems.length === 0) {
    console.error('[Eval] Eval dataset must be a non-empty JSON array.');
    process.exitCode = 1;
    return;
  }

  // Silence noisy startup logs when emitting machine-readable JSON on stdout
  const origLog = console.log;
  const origInfo = console.info;
  if (args.json) {
    console.log = () => {};
    console.info = () => {};
  }

  const [{ db }, { tutorService }] = await Promise.all([
    import('../src/server.js'),
    import('../src/services/ai/tutor.service.js'),
  ]);

  if (args.json) {
    console.log = origLog;
    console.info = origInfo;
  }

  // 1. Validate every expected_ids and trap_ids_forbidden resolves in db
  const allQuestions = db.findAll();
  const validIds = new Set(allQuestions.map((q) => String(q.id || q._id || '')).filter(Boolean));
  const missingIds = [];

  for (const item of evalItems) {
    for (const field of ['expected_ids', 'trap_ids_forbidden']) {
      const ids = Array.isArray(item[field]) ? item[field] : [];
      for (const refId of ids) {
        if (!validIds.has(String(refId))) {
          missingIds.push({ eval_id: item.id, field, missing_id: String(refId) });
        }
      }
    }
  }

  if (missingIds.length > 0) {
    console.error(`[Eval] ERROR: ${missingIds.length} ID reference(s) do not resolve in db (${allQuestions.length} docs loaded):`);
    for (const m of missingIds) {
      console.error(`  - ${m.eval_id} [${m.field}]: ${m.missing_id}`);
    }
    if (!args.allowMissing) {
      if (args.json) {
        const errorPayload = {
          eval_path: args.evalPath,
          db_question_count: allQuestions.length,
          status: 'INVALID_EVAL_IDS',
          missing_ids: missingIds,
        };
        process.stdout.write(`${JSON.stringify(errorPayload, null, 2)}\n`);
      }
      process.exitCode = 1;
      return;
    }
    console.error('[Eval] Continuing because --allow-missing was specified.');
  }

  // 2. Build fresh BM25F index and measure latency
  const idxStart = performance.now();
  const indexStats = tutorService.buildIndex(db);
  const indexBuildMs = round4(performance.now() - idxStart);

  // 3. Execute unfiltered retrieval (top-5) across every eval query
  const results = [];
  const latenciesMs = [];

  for (const item of evalItems) {
    const expectedIds = Array.isArray(item.expected_ids) ? item.expected_ids.map(String) : [];
    const forbiddenIds = Array.isArray(item.trap_ids_forbidden) ? item.trap_ids_forbidden.map(String) : [];
    const expectedSet = new Set(expectedIds);
    const forbiddenSet = new Set(forbiddenIds);
    const isTrap = Boolean(item.is_trap);

    const t0 = performance.now();
    const top5 = tutorService.retrieve(db, item.query, 5, null);
    const latencyMs = round4(performance.now() - t0);
    latenciesMs.push(latencyMs);

    const top5Ids = top5.map((r) => r.id);
    const top3 = top5.slice(0, 3);
    const top3Ids = top3.map((r) => r.id);

    const violatedForbiddenIds = top5Ids.filter((id) => forbiddenSet.has(id));
    const trapViolated = violatedForbiddenIds.length > 0;
    const falseGrounded = isTrap && top5.length > 0;

    let hitAt1 = null;
    let hitAt3 = null;
    let recallAt5 = null;
    let reciprocalRank = null;
    let firstExpectedRank = null;

    if (!isTrap && expectedIds.length > 0) {
      hitAt1 = top5Ids.length > 0 && expectedSet.has(top5Ids[0]);
      hitAt3 = top3Ids.some((id) => expectedSet.has(id));
      const matchedCount = top5Ids.filter((id) => expectedSet.has(id)).length;
      recallAt5 = round4(matchedCount / expectedIds.length);
      const rankIdx = top5Ids.findIndex((id) => expectedSet.has(id));
      if (rankIdx !== -1) {
        firstExpectedRank = rankIdx + 1;
        reciprocalRank = round4(1 / firstExpectedRank);
      } else {
        reciprocalRank = 0;
      }
    }

    const failed = isTrap
      ? falseGrounded || trapViolated
      : !hitAt3 || trapViolated;

    results.push({
      id: item.id,
      category: item.category || 'uncategorized',
      query: item.query,
      subject_filter: item.subject_filter ?? null,
      is_trap: isTrap,
      expect_grounded: Boolean(item.expect_grounded),
      expected_ids: expectedIds,
      trap_ids_forbidden: forbiddenIds,
      hit_at_1: hitAt1,
      hit_at_3: hitAt3,
      recall_at_5: recallAt5,
      mrr: reciprocalRank,
      first_expected_rank: firstExpectedRank,
      trap_violated: trapViolated,
      violated_forbidden_ids: violatedForbiddenIds,
      false_grounded: falseGrounded,
      passed: !failed,
      latency_ms: latencyMs,
      actual_top_3: top3.map((r) => ({
        id: r.id,
        subject: r.subject,
        topic: r.topic,
        similarity_score: r.similarity_score,
      })),
      actual_top_5_ids: top5Ids,
    });
  }

  // 4. Aggregate overall and per-category metrics
  const positiveItems = results.filter((r) => !r.is_trap && r.expected_ids.length > 0);
  const trapItems = results.filter((r) => r.is_trap);
  const forbiddenCheckItems = results.filter((r) => r.trap_ids_forbidden.length > 0);

  const hit1Count = positiveItems.filter((r) => r.hit_at_1).length;
  const hit3Count = positiveItems.filter((r) => r.hit_at_3).length;
  const avgRecall5 = positiveItems.length
    ? round4(positiveItems.reduce((sum, r) => sum + r.recall_at_5, 0) / positiveItems.length)
    : 0;
  const avgMrr = positiveItems.length
    ? round4(positiveItems.reduce((sum, r) => sum + r.mrr, 0) / positiveItems.length)
    : 0;
  const trapViolationCount = forbiddenCheckItems.filter((r) => r.trap_violated).length;
  const falseGroundingCount = trapItems.filter((r) => r.false_grounded).length;

  const avgQueryMs = latenciesMs.length
    ? round4(latenciesMs.reduce((a, b) => a + b, 0) / latenciesMs.length)
    : 0;
  const p95QueryMs = round4(percentile(latenciesMs, 95));

  const categoryOrder = [
    'exact_concept',
    'acronym_symbol',
    'long_natural_language',
    'disambiguation_polysemy',
    'negation',
    'out_of_corpus_trap',
  ];
  const presentCategories = Array.from(new Set(results.map((r) => r.category)));
  const categories = [
    ...categoryOrder.filter((c) => presentCategories.includes(c)),
    ...presentCategories.filter((c) => !categoryOrder.includes(c)).sort(),
  ];

  const categoryBreakdown = {};
  for (const cat of categories) {
    const items = results.filter((r) => r.category === cat);
    const pos = items.filter((r) => !r.is_trap && r.expected_ids.length > 0);
    const traps = items.filter((r) => r.is_trap);
    const forb = items.filter((r) => r.trap_ids_forbidden.length > 0);
    categoryBreakdown[cat] = {
      total: items.length,
      positive_count: pos.length,
      trap_count: traps.length,
      hit_at_1: pos.length ? round4(pos.filter((r) => r.hit_at_1).length / pos.length) : null,
      hit_at_3: pos.length ? round4(pos.filter((r) => r.hit_at_3).length / pos.length) : null,
      recall_at_5: pos.length ? round4(pos.reduce((s, r) => s + r.recall_at_5, 0) / pos.length) : null,
      mrr: pos.length ? round4(pos.reduce((s, r) => s + r.mrr, 0) / pos.length) : null,
      trap_violations: forb.filter((r) => r.trap_violated).length,
      trap_checks: forb.length,
      false_grounded: traps.filter((r) => r.false_grounded).length,
    };
  }

  const failures = results.filter((r) => !r.passed);

  const report = {
    eval_path: args.evalPath,
    mode: 'unfiltered_top5',
    db_question_count: allQuestions.length,
    indexed_count: indexStats.total_in_collection,
    index_build_ms: indexBuildMs,
    avg_query_ms: avgQueryMs,
    p95_query_ms: p95QueryMs,
    total_queries: results.length,
    missing_ids: missingIds,
    metrics: {
      positive_queries: positiveItems.length,
      hit_at_1: positiveItems.length ? round4(hit1Count / positiveItems.length) : 0,
      hit_at_1_count: hit1Count,
      hit_at_3: positiveItems.length ? round4(hit3Count / positiveItems.length) : 0,
      hit_at_3_count: hit3Count,
      recall_at_5: avgRecall5,
      mrr: avgMrr,
      trap_violation_rate: forbiddenCheckItems.length
        ? round4(trapViolationCount / forbiddenCheckItems.length)
        : 0,
      trap_violation_count: trapViolationCount,
      forbidden_checked_queries: forbiddenCheckItems.length,
      false_grounding_rate: trapItems.length
        ? round4(falseGroundingCount / trapItems.length)
        : 0,
      false_grounding_count: falseGroundingCount,
      trap_queries: trapItems.length,
    },
    categories: categoryBreakdown,
    failures,
    results,
  };

  if (args.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }

  // 5. Crisp human-readable report
  const m = report.metrics;
  console.log('\n=== GATEForge Tutor Retrieval Eval (Unfiltered, top_k=5) ===');
  console.log(`Dataset:  ${path.relative(repoRoot, args.evalPath)} (${report.total_queries} queries)`);
  console.log(`Corpus:   ${report.indexed_count} indexed docs (index: ${indexBuildMs} ms | avg: ${avgQueryMs} ms | p95: ${p95QueryMs} ms)`);
  console.log('');
  console.log('Overall Metrics:');
  console.log(`  Hit@1:                ${padLeft(pct(m.hit_at_1_count, m.positive_queries), 6)}  (${m.hit_at_1_count}/${m.positive_queries})`);
  console.log(`  Hit@3:                ${padLeft(pct(m.hit_at_3_count, m.positive_queries), 6)}  (${m.hit_at_3_count}/${m.positive_queries})`);
  console.log(`  Recall@5:             ${padLeft(`${(m.recall_at_5 * 100).toFixed(1)}%`, 6)}  (macro avg over ${m.positive_queries} queries)`);
  console.log(`  MRR:                  ${padLeft(m.mrr.toFixed(4), 6)}`);
  console.log(`  Trap Violation Rate:  ${padLeft(pct(m.trap_violation_count, m.forbidden_checked_queries), 6)}  (${m.trap_violation_count}/${m.forbidden_checked_queries} queries with forbidden IDs)`);
  console.log(`  False Grounding Rate: ${padLeft(pct(m.false_grounding_count, m.trap_queries), 6)}  (${m.false_grounding_count}/${m.trap_queries} out-of-corpus traps)`);

  console.log('\nCategory Breakdown:');
  console.log(
    `  ${padRight('Category', 25)} ${padLeft('N', 3)}  ${padLeft('Hit@1', 6)}  ${padLeft('Hit@3', 6)}  ${padLeft('Rec@5', 6)}  ${padLeft('MRR', 6)}  ${padLeft('TrapV', 5)}  ${padLeft('FGrnd', 5)}`
  );
  console.log(`  ${'-'.repeat(76)}`);
  for (const cat of categories) {
    const c = categoryBreakdown[cat];
    console.log(
      `  ${padRight(cat, 25)} ${padLeft(c.total, 3)}  ` +
      `${padLeft(c.hit_at_1 === null ? '-' : `${(c.hit_at_1 * 100).toFixed(1)}%`, 6)}  ` +
      `${padLeft(c.hit_at_3 === null ? '-' : `${(c.hit_at_3 * 100).toFixed(1)}%`, 6)}  ` +
      `${padLeft(c.recall_at_5 === null ? '-' : `${(c.recall_at_5 * 100).toFixed(1)}%`, 6)}  ` +
      `${padLeft(c.mrr === null ? '-' : c.mrr.toFixed(3), 6)}  ` +
      `${padLeft(c.trap_checks ? `${c.trap_violations}/${c.trap_checks}` : '-', 5)}  ` +
      `${padLeft(c.trap_count ? `${c.false_grounded}/${c.trap_count}` : '-', 5)}`
    );
  }

  console.log(`\nFailures / Missed Queries (${failures.length}/${report.total_queries}):`);
  if (!failures.length) {
    console.log('  None! All positive queries hit top-3 with zero trap violations or false groundings.');
  } else {
    for (const f of failures) {
      const reasons = [];
      if (f.false_grounded) reasons.push('FALSE_GROUNDED');
      if (!f.is_trap && !f.hit_at_3) reasons.push(f.first_expected_rank ? `MISS_TOP3(rank=${f.first_expected_rank})` : 'MISS_TOP5');
      if (f.trap_violated) reasons.push(`TRAP_VIOLATION[${f.violated_forbidden_ids.join(',')}]`);

      console.log(`  [${f.id}] (${f.category}) ${reasons.join(' | ')}`);
      console.log(`    Query:    "${f.query}"`);
      if (!f.is_trap) {
        console.log(`    Expected: ${f.expected_ids.join(', ')}`);
      }
      console.log(`    Actual@3: ${formatRefs(f.actual_top_3)}`);
    }
  }
  console.log('');
}

main().catch((err) => {
  console.error('[Eval] Unexpected error:', err?.stack || err?.message || err);
  process.exitCode = 1;
});
