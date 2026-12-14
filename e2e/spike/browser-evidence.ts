import { createHash } from "node:crypto";
import type { CDPSession, Page } from "@playwright/test";
import type { Protocol } from "playwright-core/types/protocol";
import { apiOrigin, verifyOrigin } from "./target";

export type OperationRunner = <T>(name: string, kind: "action" | "navigation" | "assertion" | "otp", timeoutMs: number,
  action: () => Promise<T>) => Promise<T>;

export function safeDestination(value: string) {
  const url = new URL(value);
  const known = new Set(["oauth2", "authorize", "token", "introspect", "v1", "v2", "auth", "callback",
    "users", "profile", "session", "signin", "signup", "login", "logout", "sps", "authsvc", "policy",
    "mga", "saml20", "oidc", "en", "enrol", "register", "registration", "fido2"]);
  const segments = url.pathname.split("/").filter(Boolean);
  return {
    origin: url.origin,
    path: "/" + segments.slice(0, 12).map(s => known.has(s.toLowerCase()) ? s.toLowerCase() : ":redacted").join("/") +
      (segments.length > 12 ? "/:truncated" : ""),
    pathHash: createHash("sha256").update(url.pathname).digest("hex"),
  };
}

interface RequestEvidence {
  id: string;
  hop: number;
  service: "rp" | "verify";
  destination: ReturnType<typeof safeDestination>;
  method: string;
  resourceType: string;
  operation?: string;
  startedAt: number;
  monotonicStartedAtSeconds: number;
  timingBaseMonotonicSeconds?: number;
  responseObservedAt?: number;
  completedAt?: number;
  status?: number;
  outcome: "pending" | "complete" | "redirect" | "failed";
  timing?: Partial<Record<"dnsStart" | "dnsEnd" | "connectStart" | "connectEnd" | "sslStart" | "sslEnd" |
    "sendStart" | "sendEnd" | "receiveHeadersStart" | "receiveHeadersEnd", number>>;
  connectionReused?: boolean;
  fromServiceWorker?: boolean;
  fromDiskCache?: boolean;
  correlation?: Record<string, string>;
  networkError?: string;
  blockedReason?: string;
  corsError?: string;
  cancelled?: boolean;
  localCancellation?: string;
}

interface OperationEvidence {
  name: string;
  kind: "action" | "navigation" | "assertion" | "otp";
  timeoutMs: number;
  startedAt: number;
  endedAt?: number;
  outcome: "running" | "complete" | "timeout" | "error";
}

export interface EvidenceSnapshot {
  capturedAt: number;
  reason: string;
  coverage: { networkEnabled: boolean; requestsOmitted: number; operationsOmitted: number; disconnected: boolean };
  attribution: "inconclusive";
  facts: string[];
  requests: RequestEvidence[];
  operations: OperationEvidence[];
  page: { destination?: ReturnType<typeof safeDestination>; responsive: boolean; readyState?: string; probeMs: number };
  localHealth?: Record<string, number | boolean>;
}

export class BrowserEvidence {
  private requests: RequestEvidence[] = [];
  private current = new Map<string, { row: RequestEvidence; monotonic: number }>();
  private operations: OperationEvidence[] = [];
  private active?: OperationEvidence;
  private requestsOmitted = 0;
  private operationsOmitted = 0;
  private networkEnabled = false;
  private disconnected = false;
  private cancellation?: string;

  constructor(private page: Page, private cdp: CDPSession, private rpOrigin: string,
    private checkpoint: (snapshot: EvidenceSnapshot) => Promise<void>) {}

  async start() {
    this.cdp.on("Network.requestWillBeSent", (e: Protocol.Network.requestWillBeSentPayload) => {
      const previous = this.current.get(e.requestId);
      if (previous && e.redirectResponse) {
        this.response(previous.row, e.redirectResponse);
        previous.row.completedAt = previous.row.startedAt + (e.timestamp - previous.monotonic) * 1000;
        previous.row.outcome = "redirect";
      }
      this.current.delete(e.requestId);
      const origin = new URL(e.request.url).origin;
      if (![this.rpOrigin, apiOrigin, verifyOrigin].includes(origin) ||
        !["Document", "XHR", "Fetch"].includes(e.type ?? "")) return;
      if (this.requests.length >= 96) { this.requestsOmitted++; return; }
      const row: RequestEvidence = {
        id: e.requestId, hop: previous ? previous.row.hop + 1 : 0,
        service: origin === verifyOrigin ? "verify" : "rp", destination: safeDestination(e.request.url),
        method: e.request.method, resourceType: e.type ?? "unknown", startedAt: e.wallTime * 1000,
        monotonicStartedAtSeconds: e.timestamp, outcome: "pending",
        ...(this.active ? { operation: this.active.name } : {}),
      };
      this.requests.push(row);
      this.current.set(e.requestId, { row, monotonic: e.timestamp });
    });
    this.cdp.on("Network.responseReceived", (e: Protocol.Network.responseReceivedPayload) => {
      const value = this.current.get(e.requestId);
      if (!value) return;
      this.response(value.row, e.response);
      value.row.responseObservedAt = value.row.startedAt + (e.timestamp - value.monotonic) * 1000;
    });
    this.cdp.on("Network.loadingFinished", (e: Protocol.Network.loadingFinishedPayload) => {
      this.finish(e.requestId, e.timestamp, "complete");
    });
    this.cdp.on("Network.loadingFailed", (e: Protocol.Network.loadingFailedPayload) => {
      const value = this.current.get(e.requestId);
      if (!value) return;
      value.row.networkError = /^net::ERR_[A-Z0-9_]+$/.test(e.errorText) ? e.errorText : "unclassified";
      value.row.cancelled = e.canceled === true;
      if (e.blockedReason) value.row.blockedReason = e.blockedReason;
      if (e.corsErrorStatus) value.row.corsError = e.corsErrorStatus.corsError;
      if (this.cancellation) value.row.localCancellation = this.cancellation;
      this.finish(e.requestId, e.timestamp, "failed");
    });
    this.cdp.on("close", () => { this.disconnected = true; });
    await this.cdp.send("Network.enable");
    this.networkEnabled = true;
  }

  private response(row: RequestEvidence, response: Protocol.Network.Response) {
    row.status = response.status;
    row.connectionReused = response.connectionReused;
    row.fromServiceWorker = response.fromServiceWorker === true;
    row.fromDiskCache = response.fromDiskCache === true;
    if (response.timing) {
      row.timingBaseMonotonicSeconds = response.timing.requestTime;
      row.timing = {};
      for (const key of ["dnsStart", "dnsEnd", "connectStart", "connectEnd", "sslStart", "sslEnd",
        "sendStart", "sendEnd", "receiveHeadersStart", "receiveHeadersEnd"] as const) {
        const value = response.timing[key];
        if (typeof value === "number" && Number.isFinite(value) && value >= 0) row.timing[key] = value;
      }
    }
    const correlation: Record<string, string> = {};
    for (const [name, value] of Object.entries(response.headers)) {
      if (["x-request-id", "x-correlation-id", "x-global-transaction-id", "traceparent"].includes(name.toLowerCase()) &&
        /^[A-Za-z0-9._:-]{1,128}$/.test(String(value))) correlation[name.toLowerCase()] = String(value);
    }
    if (Object.keys(correlation).length) row.correlation = correlation;
  }

  private finish(id: string, monotonic: number, outcome: "complete" | "failed") {
    const value = this.current.get(id);
    if (!value) return;
    value.row.completedAt = value.row.startedAt + (monotonic - value.monotonic) * 1000;
    value.row.outcome = outcome;
    this.current.delete(id);
  }

  operation: OperationRunner = async (name, kind, timeoutMs, action) => {
    if (!/^[a-z0-9.-]{1,80}$/.test(name) || !Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new Error("Invalid browser evidence operation.");
    }
    const operation: OperationEvidence = { name, kind, timeoutMs, startedAt: Date.now(), outcome: "running" };
    if (this.operations.length < 96) this.operations.push(operation); else this.operationsOmitted++;
    this.active = operation;
    let timer: NodeJS.Timeout | undefined;
    try {
      const deadline = new Promise<never>((_, reject) => {
        if (kind === "otp") return;
        timer = setTimeout(() => reject(Object.assign(new Error("Browser operation deadline exceeded."), { name: "TimeoutError" })), timeoutMs);
      });
      const result = await Promise.race([Promise.resolve().then(action), deadline]);
      operation.outcome = "complete";
      return result;
    } catch (error) {
      operation.outcome = error instanceof Error && ["TimeoutError", "OtpTimeoutError", "SessionDeadlineError"].includes(error.name) ? "timeout" : "error";
      operation.endedAt = Date.now();
      await this.checkpoint(await this.snapshot("operation-failure"));
      throw error;
    } finally {
      clearTimeout(timer);
      operation.endedAt ??= Date.now();
      this.active = undefined;
    }
  };

  markCancellation(reason: string) { this.cancellation = reason; }

  async snapshot(reason: string): Promise<EvidenceSnapshot> {
    const capturedAt = Date.now();
    const requests = structuredClone(this.requests);
    const operations = structuredClone(this.operations);
    const page: EvidenceSnapshot["page"] = { responsive: false, probeMs: 0 };
    const currentUrl = this.page.url();
    if (/^https?:/.test(currentUrl)) page.destination = safeDestination(currentUrl);
    const started = performance.now();
    let timer: NodeJS.Timeout | undefined;
    try {
      const result = await Promise.race([
        this.cdp.send("Runtime.evaluate", { expression: "document.readyState", returnByValue: true, timeout: 500 }),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Renderer probe timed out.")), 750); }),
      ]);
      if (["loading", "interactive", "complete"].includes(result.result.value)) {
        page.responsive = true;
        page.readyState = result.result.value;
      }
    } catch {
      // Closed or unresponsive renderers are evidence, not successful health probes.
      page.responsive = false;
    } finally { clearTimeout(timer); page.probeMs = Math.round(performance.now() - started); }
    return {
      capturedAt, reason, requests, operations, page, attribution: "inconclusive",
      coverage: { networkEnabled: this.networkEnabled, requestsOmitted: this.requestsOmitted,
        operationsOmitted: this.operationsOmitted, disconnected: this.disconnected },
      facts: [
        ...(requests.some(r => r.service === "verify" && (r.status ?? 0) >= 500) ? ["verify-http-5xx-observed"] : []),
        ...(requests.some(r => r.service === "verify" && r.status === 429) ? ["verify-http-429-observed"] : []),
        ...(requests.some(r => r.service === "verify" && r.outcome === "pending" && !r.responseObservedAt)
          ? ["verify-request-started-without-observed-response-headers"] : []),
        ...(requests.some(r => r.outcome === "pending" && r.responseObservedAt)
          ? ["response-headers-observed-body-incomplete"] : []),
      ],
    };
  }
}
