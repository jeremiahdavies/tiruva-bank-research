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
const arities = { migrate: 0, inspect: 2, approve: 4, limits: 3, disable: 0, status: 0, recover: 0 };
if (!Object.hasOwn(arities, command) || args.length !== arities[command]) {
  console.error("Use migrate, inspect CERT ENGAGEMENT, approve CERT ENGAGEMENT ID ACTOR, limits DAILY MONTHLY MAX_RUNNING, disable, status, or recover.");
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
  } else {
    const [certificate, engagement, reviewedId, actor] = args;
    if (!Object.hasOwn(engagements, engagement)) throw new Error("Unknown engagement");
    const brief = buildBrief(await new BankFindClient().loadBank(certificate), certificate);
    const input = await prepareAnalysis(brief, toWire(brief), engagement, "live");
    if (command === "approve") {
      if (input.id !== reviewedId) throw new Error("Evidence or configuration changed. Review the current identity.");
      console.log(JSON.stringify(await store.approve(input, actor)));
    } else {
      console.log(JSON.stringify({ certificate: input.certificate, name: brief.institution.name,
        reportingDate: brief.quarters.at(-1)?.date, engagement, id: input.id, maxCallMicrousd }));
    }
  }
} finally {
  await runtime.dispose();
}
