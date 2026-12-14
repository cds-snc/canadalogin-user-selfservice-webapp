import assert from "node:assert/strict";
import { test } from "node:test";
import { isSignupResult, runSignupSession, signupOrigin, signupEmailDomain } from "./signup-session";
import { apiOrigin, verifyOrigin } from "./target";

test("invalid input returns a timed, structured failure without opening a browser", async () => {
  const result = await runSignupSession("person@example.com");
  assert.ok(isSignupResult(result));
  assert.equal(result.status, "failure");
  if (result.status === "failure") assert.equal(result.stage, "input");
  assert.ok(result.stageDurationsMs.input >= 0);
  assert.equal(signupOrigin, "https://app.login-connexion.alpha.canada.ca");
  assert.equal(apiOrigin, "https://api.login-connexion.alpha.canada.ca");
  assert.equal(verifyOrigin, "https://auth.login-connexion.alpha.canada.ca");
  assert.equal(signupEmailDomain, "loadtest.dev.login-connexion.alpha.canada.ca");
  const success = { ...result, status: "success", userId: "test-user", passkeyCount: 1 };
  assert.ok(isSignupResult({ ...success, finalUrl: `${signupOrigin}/en` }));
  assert.equal(isSignupResult({ ...success, finalUrl: "https://app.dev.login-connexion.alpha.canada.ca/en" }), false);
});
