import { defineConfig } from "@playwright/test";
import config from "./playwright.config";
import { env } from "./support/env";

if (
  env.baseURL !== "https://app.dev.login-connexion.alpha.canada.ca"
) {
  throw new Error(
    "The signup probe only supports dev. Set E2E_BASE_URL=https://app.dev.login-connexion.alpha.canada.ca.",
  );
}

export default defineConfig({
  ...config,
  testDir: "./probes",
  projects: [{ name: "signup-probe" }],
  retries: 0,
  reporter: "list",
  use: {
    ...config.use,
    headless: true,
    storageState: { cookies: [], origins: [] },
    trace: "off",
    video: "off",
    screenshot: "off",
  },
});
