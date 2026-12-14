import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { chromium } from "@playwright/test";
import { openSessionBrowser, SessionDeadlineError } from "./session-browser";
import { SessionTelemetry, safeErrorType, type SessionProgress } from "./telemetry";
import { signupOrigin, apiOrigin, verifyOrigin } from "./target";

test("OTP receipt metadata survives progress and snapshots without recording the code", async () => {
  const events: SessionProgress[] = [];
  const telemetry = new SessionTelemetry("email-verification", async value => { events.push(value); });
  const requestedAt = Date.now();
  telemetry.otp = { requestedAt, waitStartedAt: requestedAt + 500, deadlineAt: requestedAt + 90500 };
  await telemetry.enter("otp-wait");
  assert.deepEqual(events[0].otp, telemetry.otp);
  telemetry.otp = { ...telemetry.otp, receivedAt: requestedAt + 1000, observedAt: requestedAt + 1500, messageId: "test-message" };
  await telemetry.enter("otp-submit");
  assert.equal(events[0].otp?.receivedAt, undefined);
  assert.deepEqual(events[1].otp, telemetry.otp);
  assert.deepEqual(telemetry.snapshot().otp, telemetry.otp);
  assert.equal("code" in (telemetry.snapshot().otp ?? {}), false);
});

test("browser telemetry measures delays and HTTP failures without exposing URLs or breaking isolation", async () => {
  const headers: (string | string[] | undefined)[] = [];
  let cacheRequests = 0;
  const outsideHeaders: (string | string[] | undefined)[] = [];
  const cookieHeaders: (string | undefined)[] = [];
  const outside = createServer((request, response) => {
    outsideHeaders.push(request.headers["x-load-testing"]);
    response.writeHead(200, { "Access-Control-Allow-Origin": "*" });
    response.end("outside");
  });
  await new Promise<void>((resolve) => outside.listen(0, "127.0.0.1", resolve));
  const outsideAddress = outside.address();
  assert.ok(outsideAddress && typeof outsideAddress !== "string");
  const outsideOrigin = `http://127.0.0.1:${outsideAddress.port}`;
  const server = createServer((request, response) => {
    headers.push(request.headers["x-load-testing"]);
    if (request.url === "/cookie-check") cookieHeaders.push(request.headers.cookie);
    if (request.url === "/cached") {
      cacheRequests++;
      response.writeHead(200, { "Cache-Control": "max-age=3600" });
    } else if (request.url === "/redirect") {
      response.writeHead(302, { Location: outsideOrigin });
    } else if (request.url === "/delayed") {
      setTimeout(() => { response.writeHead(200); response.end("synthetic"); }, 100);
      return;
    } else {
      response.writeHead(429);
    }
    response.end("fake-password");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const first = await openSessionBrowser(origin, browser);
    const events: SessionProgress[] = [];
    const telemetry = new SessionTelemetry("browser", async (value) => { events.push(value); });
    const { page } = await first.newPage();
    telemetry.watch(page, origin);
    await telemetry.enter("otp-wait");
    await new Promise((resolve) => setTimeout(resolve, 25));
    await page.goto(`${origin}/fake-private-key?token=fake-password`);
    await telemetry.enter("profile");
    assert.ok(telemetry.snapshot().stageDurationsMs["otp-wait"] >= 20);
    assert.equal(telemetry.snapshot().diagnostics[0].status, 429);
    assert.ok(telemetry.snapshot().httpTimings.rp.count >= 1);
    await page.goto(`${origin}/delayed`);
    const timed = telemetry.snapshot().httpRequests?.find((value) => value.status === 200 && value.resourceType === "document");
    assert.ok(timed && timed.requestToFirstByteMs !== undefined && timed.requestToFirstByteMs >= 80);
    assert.ok(timed.ttfbMs !== undefined && timed.totalMs !== undefined && timed.totalMs >= timed.ttfbMs);
    assert.equal(JSON.stringify(telemetry.snapshot()).includes("fake-private-key"), false);
    assert.equal(JSON.stringify(telemetry.snapshot()).includes("fake-password"), false);
    assert.equal(JSON.stringify(events).includes("fake-password"), false);
    assert.equal(JSON.stringify(events).includes("fake-private-key"), false);
    assert.equal(safeErrorType(Object.assign(new Error("fake-password"), { name: "fakePassword" })), "OtherError");
    await page.evaluate(async () => {
      await (await fetch("/cached")).text();
      await (await fetch("/cached")).text();
    });
    assert.equal(cacheRequests, 1, "Adding headers must preserve browser HTTP caching.");
    await page.goto(`${origin}/redirect`);
    assert.ok(headers.length >= 3 && headers.every((value) => value === "true"));
    assert.ok(outsideHeaders.length > 0 && outsideHeaders.every((value) => value === undefined));
    await first.context.addCookies([{ name: "isolated", value: "first", url: origin }]);
    await page.goto(`${origin}/cookie-check`);
    assert.deepEqual(cookieHeaders, ["isolated=first"], "Adding headers must preserve authentication cookies.");
    const second = await openSessionBrowser(origin, browser);
    assert.equal((await second.context.cookies()).length, 0);
    await first.close();
    await second.close();
    const staging = await openSessionBrowser(signupOrigin, browser);
    const requests: { origin: string; header?: string }[] = [];
    await staging.context.route("**/*", async (route) => {
      requests.push({ origin: new URL(route.request().url()).origin,
        header: (await route.request().allHeaders())["x-load-testing"] });
      await route.fulfill({ status: 429, contentType: "text/html", body: "Synthetic response" });
    });
    const { page: stagingPage } = await staging.newPage();
    const stagingTelemetry = new SessionTelemetry("browser");
    stagingTelemetry.watch(stagingPage, signupOrigin);
    const devApi = "https://api.dev.login-connexion.alpha.canada.ca";
    for (const url of [signupOrigin, apiOrigin, verifyOrigin, devApi]) {
      await stagingPage.goto(`${url}/__spike_test__`);
    }
    assert.deepEqual(requests, [
      { origin: signupOrigin, header: "true" }, { origin: apiOrigin, header: "true" },
      { origin: verifyOrigin, header: undefined }, { origin: devApi, header: undefined },
    ]);
    assert.deepEqual(stagingTelemetry.snapshot().diagnostics.map((value) => value.service), ["rp", "rp", "verify", "other"]);
    await staging.close();
    const expired = await openSessionBrowser(origin, browser, 5);
    await new Promise((resolve) => setTimeout(resolve, 15));
    await assert.rejects(expired.close(), SessionDeadlineError);
    assert.ok(browser.isConnected());
  } finally {
    await browser.close();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await new Promise<void>((resolve, reject) => outside.close((error) => error ? reject(error) : resolve()));
  }
});
