import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

const remote = process.env.PLAYWRIGHT_BASE_URL;
export default defineConfig({
  ...base,
  workers: 1,
  use: { ...base.use, baseURL: remote || "http://127.0.0.1:8787" },
  webServer: remote
    ? []
    : [
        {
          command: "npm run dev:worker",
          url: "http://127.0.0.1:8787/health",
          reuseExistingServer: !process.env.CI,
        },
      ],
});
