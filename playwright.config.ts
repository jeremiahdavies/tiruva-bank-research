import { defineConfig } from "@playwright/test";

const port = 4173;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./browser-test",
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  use: {
    baseURL,
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  },
  webServer: {
    command: "npm run serve -- --fixtures",
    url: baseURL,
    env: { BRIEF_PORT: String(port) },
    reuseExistingServer: !process.env.CI,
  },
});
