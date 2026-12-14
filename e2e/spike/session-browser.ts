import { chromium, devices, type Browser, type BrowserContext } from "@playwright/test";
import { apiOrigin } from "./target";

export class SessionDeadlineError extends Error {}
export class LoadTestHeaderError extends Error {}

const beforeBrowserClose = new WeakMap<Browser, Set<(reason: string) => Promise<void>>>();

export async function closeBrowserWithEvidence(browser: Browser, reason: string) {
  try {
    const captures = await Promise.allSettled([...beforeBrowserClose.get(browser) ?? []].map(capture => capture(reason)));
    const failed = captures.find(result => result.status === "rejected");
    if (failed?.status === "rejected") throw failed.reason;
  } finally { await browser.close(); }
}

export async function openSessionBrowser(origin: string, shared?: Browser, timeoutMs = 240_000) {
  const browser = shared ?? await chromium.launch({ headless: true });
  let context: BrowserContext;
  try {
    context = await browser.newContext({
      ...devices["Desktop Chrome"], baseURL: origin,
      locale: "en-CA", timezoneId: "America/Toronto",
    });
  } catch (error) {
    if (!shared) await browser.close();
    throw error;
  }
  context.setDefaultTimeout(20_000);
  context.setDefaultNavigationTimeout(30_000);
  let timedOut = false;
  let closing = false;
  let headerFailed = false;
  let beforeClose: ((reason: string) => Promise<void>) | undefined;
  let captureWork: Promise<void> | undefined;
  const capture = (reason: string) => {
    captureWork ??= beforeClose?.(reason) ?? Promise.resolve();
    return captureWork;
  };
  const captures = beforeBrowserClose.get(browser) ?? new Set<(reason: string) => Promise<void>>();
  captures.add(capture);
  beforeBrowserClose.set(browser, captures);
  async function closeContext(reason: string) {
    try { await capture(reason); } finally { closing = true; await context.close(); }
  }
  const wafOrigins = new Set([new URL(origin).origin, apiOrigin]);
  const timer = setTimeout(() => {
    timedOut = true;
    void closeContext("session-deadline").catch(() => console.error("Could not preserve/close an expired browser session."));
  }, timeoutMs);
  timer.unref();
  return {
    context,
    setBeforeClose(callback: (reason: string) => Promise<void>) { beforeClose = callback; },
    async newPage() {
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      cdp.on("Fetch.requestPaused", ({ requestId, request }: {
        requestId: string; request: { url: string; headers: Record<string, string> };
      }) => {
        const headers = Object.entries(request.headers)
          .filter(([name]) => name.toLowerCase() !== "x-load-testing")
          .map(([name, value]) => ({ name, value }));
        if (wafOrigins.has(new URL(request.url).origin)) headers.push({ name: "X-LOAD-TESTING", value: "true" });
        void cdp.send("Fetch.continueRequest", { requestId, headers }).catch(() => {
          if (closing || page.isClosed()) return;
          headerFailed = true;
          console.error("Could not apply load-test request headers; closing the session.");
          void closeContext("header-failure").catch(() => console.error("Could not preserve/close a session after a header failure."));
        });
      });
      try {
        await cdp.send("Fetch.enable", {
          patterns: [...wafOrigins].map((url) => ({ urlPattern: `${url}/*`, requestStage: "Request" as const })),
        });
      } catch (error) {
        headerFailed = true;
        throw error;
      }
      return { page, cdp };
    },
    async close() {
      clearTimeout(timer);
      try {
        await closeContext("session-close");
      } finally {
        captures.delete(capture);
        if (!shared) await browser.close();
      }
      if (timedOut) throw new SessionDeadlineError("Browser session exceeded its deadline.");
      if (headerFailed) throw new LoadTestHeaderError("Could not apply load-test request headers.");
    },
  };
}
