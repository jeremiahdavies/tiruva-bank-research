import { build } from "esbuild";
import { Miniflare, Response as LocalResponse } from "miniflare";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const fixtureMode = process.argv.includes("--fixtures");
const publicMode = process.argv.includes("--public");
if (publicMode && fixtureMode) throw new Error("Choose either the public build or the fixture runtime.");
const openAiKey = fixtureMode || publicMode ? "" : process.env.OPENAI_API_KEY?.trim();
const port = Number(process.env.BRIEF_PORT ?? 3000);
const host = process.env.BRIEF_HOST ?? "127.0.0.1";
const fromRoot = path => fileURLToPath(new URL(`../${path}`, import.meta.url));
const release = ".cloudflare/output/v1/workers/default";
const compiled = publicMode ? undefined : await build({
  entryPoints: [fromRoot(fixtureMode ? "browser-test/fixture-worker.ts" : "src/worker.ts")],
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
});
const releaseConfig = publicMode ? JSON.parse(await readFile(fromRoot(`${release}/worker.config.json`), "utf8")) : undefined;
const contents = compiled?.outputFiles[0].text ?? await readFile(fromRoot(`${release}/bundle/index.js`), "utf8");

const runtime = new Miniflare({
  host, port,
  workers: [{
    config: {
      name: "bank-research-assistant",
      ...(releaseConfig ? { env: releaseConfig.env } : openAiKey ? { env: { OPENAI_API_KEY: { type: "text", value: openAiKey } } } : {}),
      compatibilityDate: releaseConfig?.compatibilityDate ?? "2026-12-21",
      manifest: {
        mainModule: "worker.js",
        modules: { "worker.js": { type: "esm", contents } },
      },
      assets: {
        directory: fromRoot(publicMode ? `${release}/assets` : "web-dist"),
        hasUserWorker: true,
        runWorkerFirst: ["/api/*"],
      },
    },
    // Use the Node process's configured proxy for this fixed public endpoint in local live mode.
    ...(fixtureMode ? {} : { dev: {
      outboundService: {
        type: "fetcher",
        async handler(request) {
          const url = new URL(request.url);
          const bankFind = url.origin === "https://api.fdic.gov" && request.method === "GET"
            && ["/banks/institutions", "/banks/financials"].includes(url.pathname);
          const openAi = Boolean(openAiKey) && url.href === "https://api.openai.com/v1/responses" && request.method === "POST";
          if (!bankFind && !openAi) return new LocalResponse(null, { status: 403 });
          const response = openAi
            ? await fetch(url, {
              method: "POST", body: await request.text(),
              headers: { Authorization: `Bearer ${openAiKey}`, "Content-Type": "application/json" },
              redirect: "error", signal: AbortSignal.timeout(12_250),
            })
            : await fetch(url, {
              headers: { Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(9500),
            });
          return new LocalResponse(response.body, {
            status: response.status,
            headers: { "Content-Type": response.headers.get("Content-Type") ?? "application/json" },
          });
        },
      },
    } }),
  }],
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => void runtime.dispose());
}
console.log(`Bank brief · ${fixtureMode ? "frozen fixtures" : publicMode ? "public release build" : "live FDIC"} · ${await runtime.ready}`);
