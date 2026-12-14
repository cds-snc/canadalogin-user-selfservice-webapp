import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { Socket } from "node:net";
import { test } from "node:test";
import { chromium } from "@playwright/test";
import { SessionTelemetry, type SessionProgress } from "./telemetry";
import { closeBrowserWithEvidence, openSessionBrowser } from "./session-browser";
import { safeDestination } from "./browser-evidence";
import { verifyOrigin } from "./target";

test("safe destinations redact query strings, credentials and unknown path segments", () => {
  const value = safeDestination("https://user:password@example.test/oauth2/authorize/private-code?token=private-token#private-fragment");
  assert.equal(value.path, "/oauth2/authorize/:redacted");
  assert.equal(value.origin, "https://example.test");
  assert.match(value.pathHash, /^[a-f0-9]{64}$/);
  for (const secret of ["user", "password", "private-code", "private-token", "private-fragment"]) {
    assert.equal(JSON.stringify(value).includes(secret), false);
  }
});

test("synthetic network, UI and shutdown failures preserve facts without blaming IBM", async () => {
  const sockets = new Set<Socket>();
  const server = createServer((request, response) => {
    if (request.url?.startsWith("/headers")) return;
    if (request.url?.startsWith("/body")) {
      response.writeHead(200, { "Content-Type": "text/html" });
      response.flushHeaders(); response.write("<html>pending");
      return;
    }
    if (request.url?.startsWith("/redirect")) {
      response.writeHead(302, { Location: "/oauth2/authorize/private-path?code=private-query" });
    } else {
      response.writeHead(200, { "Content-Type": "text/html", "X-Request-ID": "correlation-123", "Set-Cookie": "secret-cookie=private-cookie" });
    }
    response.end("<html><body>synthetic</body></html>");
  });
  server.on("connection", socket => { sockets.add(socket); socket.on("close", () => sockets.delete(socket)); });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const mode of ["headers", "body", "ui", "shutdown", "local-cpu", "renderer-cpu"] as const) {
      const session = await openSessionBrowser(origin, browser);
      const { page, cdp } = await session.newPage();
      const checkpoints: SessionProgress[] = [];
      const telemetry = new SessionTelemetry("password", async value => { checkpoints.push(value); });
      const evidence = await telemetry.attachEvidence(page, cdp, origin);
      session.setBeforeClose(reason => telemetry.captureEvidence(reason));
      if (mode === "headers" || mode === "body") {
        await assert.rejects(evidence.operation(`test.${mode}`, "navigation", 200,
          () => page.goto(`${origin}/${mode}`)));
      } else {
        await page.goto(`${origin}/redirect`);
        if (mode === "shutdown") {
          const started = page.waitForRequest("**/headers");
          const pending = page.evaluate(() => fetch("/headers").then(r => r.text())).then(
            () => "complete", () => "closed");
          await started;
          await telemetry.captureEvidence("worker-shutdown");
          await session.close();
          assert.equal(await pending, "closed");
        } else if (mode === "renderer-cpu") {
          const pressure = page.evaluate(() => {
            const until = Date.now() + 1500;
            while (Date.now() < until) { /* Synthetic renderer pressure. */ }
          });
          await new Promise(resolve => setTimeout(resolve, 50));
          await telemetry.captureEvidence("synthetic-renderer-pressure");
          assert.equal(telemetry.snapshot().evidence?.page.responsive, false);
          await pressure;
        } else if (mode === "local-cpu") {
          await assert.rejects(evidence.operation("test.local-cpu", "action", 20, async () => {
            const until = performance.now() + 80;
            while (performance.now() < until) { /* Synthetic CPU pressure. */ }
            await new Promise(resolve => setTimeout(resolve, 100));
          }));
        } else {
          await assert.rejects(evidence.operation("test.missing-ui", "assertion", 200,
            () => page.locator("#missing-element").waitFor({ timeout: 100 })));
        }
      }
      const first = checkpoints.find(c => c.evidence)?.evidence;
      assert.ok(first);
      assert.equal(first.attribution, "inconclusive");
      assert.equal(first.facts.some(f => f.includes("verify")), false);
      if (mode === "headers" || mode === "shutdown") {
        assert.ok(first.requests.some(r => r.outcome === "pending" && !r.responseObservedAt));
      }
      if (mode === "body") {
        assert.ok(first.requests.some(r => r.outcome === "pending" && r.responseObservedAt && r.status === 200));
      }
      if (mode === "ui") {
        assert.equal(first.operations.at(-1)?.kind, "assertion");
        assert.equal(first.page.responsive, true);
        assert.ok(first.requests.some(r => r.outcome === "redirect" && r.hop === 0));
        assert.ok(first.requests.some(r => r.hop === 1 && r.correlation?.["x-request-id"] === "correlation-123"));
      }
      await session.close();
      assert.deepEqual(telemetry.snapshot().evidence, first, "Cleanup must not overwrite the pre-close evidence.");
      const json = JSON.stringify(checkpoints);
      for (const secret of ["private-path", "private-query", "private-cookie", "secret-cookie"]) {
        assert.equal(json.includes(secret), false);
      }
    }
    const session = await openSessionBrowser(origin, browser);
    const { page, cdp } = await session.newPage();
    const telemetry = new SessionTelemetry("password");
    const evidence = await telemetry.attachEvidence(page, cdp, origin);
    await page.route(`${verifyOrigin}/**`, route => route.fulfill({
      status: 503, headers: { "Access-Control-Allow-Origin": "*", "X-Request-ID": "upstream-123" }, body: "synthetic",
    }));
    await page.goto(origin);
    await page.evaluate(async url => { await (await fetch(url)).text(); }, `${verifyOrigin}/oauth2/authorize?code=private-code`);
    const observed = await evidence.snapshot("synthetic-response");
    assert.ok(observed.facts.includes("verify-http-5xx-observed"));
    assert.equal(observed.attribution, "inconclusive");
    await session.close();
    const truncated = await openSessionBrowser(origin, browser);
    const { page: truncatedPage, cdp: truncatedCdp } = await truncated.newPage();
    const limited = await new SessionTelemetry("synthetic").attachEvidence(truncatedPage, truncatedCdp, origin);
    await truncatedPage.goto(origin);
    await truncatedPage.evaluate(async () => {
      for (let index = 0; index < 105; index++) await (await fetch(`/sample/${index}`)).text();
    });
    const partial = await limited.snapshot("synthetic-capacity");
    assert.equal(partial.requests.length, 96);
    assert.ok(partial.coverage.requestsOmitted >= 10);
    assert.equal(partial.attribution, "inconclusive");
    assert.ok(Buffer.byteLength(JSON.stringify(partial)) < 150000);
    await truncated.close();
    const durable = await openSessionBrowser(origin, browser);
    const { page: durablePage, cdp: durableCdp } = await durable.newPage();
    let releaseWrite: (() => void) | undefined;
    let writeStarted: (() => void) | undefined;
    const writing = new Promise<void>(resolve => { writeStarted = resolve; });
    const blockedWrite = new Promise<void>(resolve => { releaseWrite = resolve; });
    const durableTelemetry = new SessionTelemetry("password", async () => { writeStarted?.(); await blockedWrite; });
    const durableEvidence = await durableTelemetry.attachEvidence(durablePage, durableCdp, origin);
    durable.setBeforeClose(reason => durableTelemetry.captureEvidence(reason));
    const failed = assert.rejects(durableEvidence.operation("test.durable", "navigation", 100,
      () => durablePage.goto(`${origin}/headers`)));
    await writing;
    const closing = durable.close();
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(durablePage.isClosed(), false, "The context must wait for the evidence write.");
    releaseWrite?.();
    await failed; await closing;
    const last = await openSessionBrowser(origin, browser);
    const { page: lastPage } = await last.newPage();
    let captured = false;
    last.setBeforeClose(async () => { assert.equal(lastPage.isClosed(), false); captured = true; throw new Error("Synthetic evidence write failure"); });
    await assert.rejects(closeBrowserWithEvidence(browser, "worker-shutdown"), /Synthetic evidence write failure/);
    assert.equal(captured, true);
    assert.equal(browser.isConnected(), false);
  } finally {
    await browser.close();
    for (const socket of sockets) socket.destroy();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
