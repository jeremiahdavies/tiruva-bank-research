import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "tiruva-bank-research",
    entrypoint: "./src/public-worker.ts",
    compatibilityDate: "2026-12-24",
    domains: ["tiruva.io"],
    workersDev: false,
    previewUrls: false,
    assets: { runWorkerFirst: ["/api/*"] },
    env: {
      FDIC_LIMIT: bindings.rateLimit({ namespace: "31001", simple: { limit: 30, period: 60 } }),
    },
    observability: {
      enabled: true,
      logs: { enabled: true, headSamplingRate: 0.1 },
      traces: { enabled: true, headSamplingRate: 0.01 },
    },
  },
});
