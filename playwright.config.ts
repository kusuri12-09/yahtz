import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const executablePath = existsSync(chrome)
  ? chrome
  : existsSync(edge)
    ? edge
    : undefined;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  workers: 2,
  timeout: 60_000,
  use: {
    baseURL: "http://127.0.0.1:5173",
    viewport: { width: 1280, height: 900 },
    reducedMotion: "reduce",
    launchOptions: executablePath ? { executablePath } : {},
  },
  webServer: [
    {
      command: "npm run dev:web -- --port 5173 --strictPort",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "npm run start",
      url: "http://127.0.0.1:2567/health",
      reuseExistingServer: !process.env.CI,
    },
  ],
});
