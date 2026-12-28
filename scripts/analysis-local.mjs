import { readFile } from "node:fs/promises";
import { Miniflare } from "miniflare";
import { prepareAnalysis } from "../dist/src/analysis-input.js";
import { AnalysisStore, maxCallMicrousd } from "../dist/src/analysis-store.js";
import { BankFindClient } from "../dist/src/bankfind.js";
import { buildBrief } from "../dist/src/brief.js";
import { toWire } from "../dist/src/brief-wire.js";
import { engagements } from "../dist/src/signal-config.js";
import { analysisBinding, analysisPersistence } from "./analysis-local-binding.mjs";

const [command, ...args] = process.argv.slice(2);
const arities = { migrate: 0, inspect: 2, approve: 4, limits: 3, disable: 0, status: 0, recover: 0, job: 1, "check-approval": 1, reconcile: 4 };
if (!Object.hasOwn(arities, command) || args.length !== arities[command]) {
  console.error("Use migrate, inspect CERT ENGAGEMENT, approve CERT ENGAGEMENT ID ACTOR, limits DAILY MONTHLY MAX_RUNNING, disable, status, recover, job ID, check-approval ID, or reconcile ID ACTUAL_MICROUSD ACTOR NOTE.");
  process.exit(2);
}

const runtime = new Miniflare({
  resourcePersistencePath: analysisPersistence,
  workers: [{ config: {
    name: "bank-research-assistant",
    compatibilityDate: "2026-12-21",
    env: { ANALYSIS_DB: analysisBinding },
    manifest: { mainModule: "worker.js", modules: { "worker.js": { type: "esm",
      contents: "export default { fetch: () => new Response(null, { status: 404 }) };" } } },
  } }],
});

function analysisId(value) {
  if (!/^[0-9a-f]{64}$/.test(value)) throw new Error("Use the 64-character analysis ID.");
  return value;
}

async function currentInput(certificate, engagement) {
  if (!Object.hasOwn(engagements, engagement)) throw new Error("Unknown engagement");
  const brief = buildBrief(await new BankFindClient().loadBank(certificate), certificate);
  return prepareAnalysis(brief, toWire(brief), engagement, "live");
}

try {
  const db = await runtime.getD1Database("ANALYSIS_DB");
  const store = new AnalysisStore(db);
  if (command === "migrate") {
    // This migration contains only semicolon-delimited SQL statements. Run while the runner is stopped.
    await db.prepare("CREATE TABLE IF NOT EXISTS analysis_migrations (version TEXT PRIMARY KEY)").run();
    const migration = "0001_analysis";
    if (!await db.prepare("SELECT version FROM analysis_migrations WHERE version = ?").bind(migration).first()) {
      const sql = await readFile(new URL(`../migrations/${migration}.sql`, import.meta.url), "utf8");
      await db.batch([...sql.split(";").map(statement => statement.trim()).filter(Boolean).map(statement => db.prepare(statement)),
        db.prepare("INSERT INTO analysis_migrations VALUES (?)").bind(migration)]);
    }
  } else if (command === "limits") {
    const [daily, monthly, running] = args.map(Number);
    if (!args.every(arg => /^\d+$/.test(arg)) || ![daily, monthly, running].every(Number.isSafeInteger) ||
        daily < maxCallMicrousd || monthly < daily || running < 1) throw new Error("Invalid micro-USD or concurrency limits");
    await db.prepare(`UPDATE analysis_policy SET enabled = 1, daily_microusd = ?, monthly_microusd = ?,
      max_running = ? WHERE id = 1`).bind(daily, monthly, running).run();
  } else if (command === "disable") {
    await db.prepare("UPDATE analysis_policy SET enabled = 0 WHERE id = 1").run();
  } else if (command === "status") {
    console.log(JSON.stringify(await store.budget()));
  } else if (command === "recover") {
    console.log(JSON.stringify({ expired: await store.recoverExpired() }));
  } else if (command === "job" || command === "check-approval") {
    const id = analysisId(args[0]);
    const job = await store.job(id);
    if (!job) throw new Error("Analysis job not found.");
    if (command === "check-approval" && job.state === "approved") {
      const current = await currentInput(job.certificate, job.engagement);
      if (current.id !== id) {
        await store.markStale(id);
        console.log(JSON.stringify({ job: await store.job(id), currentId: current.id }));
        process.exitCode = 1;
      } else {
        console.log(JSON.stringify({ job, currentId: current.id }));
      }
    } else {
      console.log(JSON.stringify(job));
      if (command === "check-approval") process.exitCode = 1;
    }
  } else if (command === "reconcile") {
    const [id, actual, actor, note] = args;
    if (!/^\d+$/.test(actual)) throw new Error("Supply verified usage in whole micro-USD.");
    if (!await store.reconcile(analysisId(id), Number(actual), actor, note)) {
      throw new Error("Job has no terminal, unsettled reservation to reconcile.");
    }
    console.log(JSON.stringify(await store.job(id)));
  } else {
    const [certificate, engagement, reviewedId, actor] = args;
    const input = await currentInput(certificate, engagement);
    if (command === "approve") {
      if (input.id !== analysisId(reviewedId)) {
        const prior = await store.job(reviewedId);
        if (prior?.certificate === input.certificate && prior.engagement === engagement) await store.markStale(reviewedId);
        throw new Error(`Evidence or configuration changed. Review current identity ${input.id} before approving.`);
      }
      const job = await store.approve(input, actor);
      console.log(JSON.stringify(job));
      if (job?.state !== "approved") process.exitCode = 1;
    } else {
      console.log(JSON.stringify({ certificate: input.certificate, name: input.wire.institution.name,
        reportingDate: input.wire.quarters.at(-1)?.date, engagement, id: input.id, maxCallMicrousd }));
    }
  }
} finally {
  await runtime.dispose();
}
