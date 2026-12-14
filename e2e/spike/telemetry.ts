import { existsSync, readFileSync } from "node:fs";
import type { Page, Request } from "@playwright/test";
import { apiOrigin, verifyOrigin } from "./target";
import { BrowserEvidence, type EvidenceSnapshot } from "./browser-evidence";
import type { CDPSession } from "@playwright/test";

interface Diagnostic {
  kind: "http" | "request" | "javascript";
  stage: string;
  atMs: number;
  service?: "rp" | "verify" | "other";
  status?: number;
  errorType?: string;
}

export interface SessionMeasurements {
  evidence?: EvidenceSnapshot;
  otp?: {
    requestedAt: number;
    waitStartedAt?: number;
    deadlineAt?: number;
    receivedAt?: number;
    observedAt?: number;
    messageId?: string;
  };
  stageDurationsMs: Record<string, number>;
  diagnostics: Diagnostic[];
  networkCounts: { httpErrors: number; requestFailures: number; pageErrors: number; timingsUnavailable: number };
  failureStage?: string;
  httpTimings: Record<string, { count: number; totalMs: number; maxMs: number }>;
  httpRequests?: HttpRequestTiming[];
  httpRequestsOmitted?: number;
}

export interface HttpRequestTiming {
  service: "rp" | "verify";
  stage: string;
  requestedAt: number;
  method: string;
  resourceType: string;
  outcome: "completed" | "failed";
  status?: number;
  ttfbMs?: number;
  requestToFirstByteMs?: number;
  totalMs?: number;
}

export interface SessionProgress extends SessionMeasurements {
  stage: string;
  stageStartedAt: number;
  previousStage: string;
  previousStageDurationMs: number;
}

export type ProgressReporter = (progress: SessionProgress) => Promise<void>;

export function safeErrorType(error: unknown): string {
  if (!(error instanceof Error)) return "UnknownError";
  const name = ["SessionDeadlineError", "LoadTestHeaderError"].includes(error.constructor.name) ? error.constructor.name : error.name;
  return [
    "Error", "TypeError", "SyntaxError", "RangeError", "TimeoutError", "AbortError", "SessionDeadlineError", "LoadTestHeaderError", "OtpTimeoutError", "OtpStoreError",
    "AccessDeniedException", "ThrottlingException", "ResourceNotFoundException", "ResourceExistsException",
    "ConditionalCheckFailedException", "CredentialsProviderError", "ExpiredTokenException", "ValidationException",
    "InternalServerError", "ServiceUnavailableException", "UnrecognizedClientException", "InvalidSignatureException",
  ].includes(name) ? name : "OtherError";
}

export class SessionTelemetry {
  browserEvidence?: BrowserEvidence;
  private evidence?: EvidenceSnapshot;
  private evidenceWork?: Promise<void>;
  otp?: SessionMeasurements["otp"];
  private durations: Record<string, number> = {};
  private diagnostics: Diagnostic[] = [];
  private counts = { httpErrors: 0, requestFailures: 0, pageErrors: 0, timingsUnavailable: 0 };
  private last = performance.now();
  private stageStartedAt = Date.now();
  private started = this.last;
  private failureStage?: string;
  private httpTimings: SessionMeasurements["httpTimings"] = {};
  private httpRequests: HttpRequestTiming[] = [];
  private httpRequestsOmitted = 0;

  constructor(public stage: string, private report?: ProgressReporter) {}

  async enter(stage: string) {
    const previousStage = this.stage;
    const previousStageDurationMs = Math.round(performance.now() - this.last);
    this.durations[this.stage] = (this.durations[this.stage] ?? 0) + previousStageDurationMs;
    this.stage = stage;
    this.last = performance.now();
    this.stageStartedAt = Date.now();
    await this.report?.({ stage, stageStartedAt: this.stageStartedAt, previousStage, previousStageDurationMs, ...this.snapshot() });
  }

  failed() {
    this.failureStage ??= this.stage;
  }

  snapshot(): SessionMeasurements {
    return {
      ...(this.evidence ? { evidence: this.evidence } : {}),
      ...(this.otp ? { otp: { ...this.otp } } : {}),
      stageDurationsMs: {
        ...this.durations,
        [this.stage]: (this.durations[this.stage] ?? 0) + Math.round(performance.now() - this.last),
      },
      diagnostics: [...this.diagnostics], networkCounts: { ...this.counts },
      httpTimings: Object.fromEntries(Object.entries(this.httpTimings).map(([key, value]) => [key, { ...value }])),
      httpRequests: this.httpRequests.map((value) => ({ ...value })),
      httpRequestsOmitted: this.httpRequestsOmitted,
      ...(this.failureStage ? { failureStage: this.failureStage } : {}),
    };
  }

  async attachEvidence(page: Page, cdp: CDPSession, rpOrigin: string) {
    this.browserEvidence = new BrowserEvidence(page, cdp, rpOrigin, async snapshot => {
      await this.saveEvidence(async () => snapshot);
    });
    await this.browserEvidence.start();
    return this.browserEvidence;
  }

  private saveEvidence(snapshot: () => Promise<EvidenceSnapshot>) {
    this.evidenceWork ??= (async () => {
      this.evidence = await snapshot();
      await this.checkpoint();
    })();
    return this.evidenceWork;
  }

  private async checkpoint() {
    await this.report?.({ stage: this.stage, stageStartedAt: this.stageStartedAt, previousStage: "evidence-checkpoint",
      previousStageDurationMs: 0, ...this.snapshot() });
  }

  async captureEvidence(reason: string) {
    if (!this.browserEvidence) return;
    const recorder = this.browserEvidence;
    await this.saveEvidence(() => recorder.snapshot(reason));
    this.browserEvidence.markCancellation(reason);
  }

  watch(page: Page, rpOrigin: string) {
    const service = (url: string) => {
      const origin = new URL(url).origin;
      return origin === rpOrigin || origin === apiOrigin ? "rp" : origin === verifyOrigin ? "verify" : "other";
    };
    const add = (diagnostic: Omit<Diagnostic, "stage" | "atMs">) => {
      this.diagnostics.push({ ...diagnostic, stage: this.stage, atMs: Math.round(performance.now() - this.started) });
      if (this.diagnostics.length > 8) this.diagnostics.shift();
    };
    const stages = new WeakMap<Request, string>();
    const statuses = new WeakMap<Request, number>();
    page.on("request", (request) => { stages.set(request, this.stage); });
    const measure = (request: Request, outcome: HttpRequestTiming["outcome"]) => {
      const key = service(request.url());
      if (key === "other") return;
      if (this.httpRequests.length >= 256) { this.httpRequestsOmitted++; return; }
      const timing = request.timing();
      const value: HttpRequestTiming = {
        service: key, stage: stages.get(request) ?? this.stage, requestedAt: Math.round(timing.startTime),
        method: ["GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS"].includes(request.method()) ? request.method() : "OTHER",
        resourceType: request.resourceType(), outcome,
      };
      const status = statuses.get(request);
      if (status !== undefined) value.status = status;
      if (Number.isFinite(timing.responseStart) && timing.responseStart >= 0) {
        value.ttfbMs = Math.round(timing.responseStart);
        if (Number.isFinite(timing.requestStart) && timing.requestStart >= 0 && timing.responseStart >= timing.requestStart) {
          value.requestToFirstByteMs = Math.round(timing.responseStart - timing.requestStart);
        }
      }
      if (Number.isFinite(timing.responseEnd) && timing.responseEnd >= 0) value.totalMs = Math.round(timing.responseEnd);
      this.httpRequests.push(value);
    };
    page.on("response", (response) => {
      statuses.set(response.request(), response.status());
      if (response.status() >= 400) {
        this.counts.httpErrors++;
        add({ kind: "http", service: service(response.url()), status: response.status() });
      }
    });
    page.on("requestfailed", (request) => {
      measure(request, "failed");
      this.counts.requestFailures++;
      const code = request.failure()?.errorText;
      add({ kind: "request", service: service(request.url()),
        errorType: code && /^net::ERR_[A-Z0-9_]+$/.test(code) ? code : "RequestFailed" });
    });
    page.on("requestfinished", (request) => {
      measure(request, "completed");
      const durationMs = request.timing().responseEnd;
      if (!Number.isFinite(durationMs) || durationMs < 0) { this.counts.timingsUnavailable++; return; }
      const key = service(request.url());
      const timing = this.httpTimings[key] ?? { count: 0, totalMs: 0, maxMs: 0 };
      timing.count++; timing.totalMs += Math.round(durationMs); timing.maxMs = Math.max(timing.maxMs, Math.round(durationMs));
      this.httpTimings[key] = timing;
    });
    page.on("pageerror", () => { this.counts.pageErrors++; add({ kind: "javascript", errorType: "PageError" }); });
  }
}

export function resourceReader() {
  const memoryPath = ["/sys/fs/cgroup/memory.current", "/sys/fs/cgroup/memory/memory.usage_in_bytes"].find(existsSync);
  const cpuPath = ["/sys/fs/cgroup/cpu.stat", "/sys/fs/cgroup/cpuacct/cpuacct.usage",
    "/sys/fs/cgroup/cpu,cpuacct/cpuacct.usage"].find(existsSync);
  if (!memoryPath || !cpuPath) throw new Error("Container memory/CPU cgroup metrics are unavailable.");
  return () => {
    const memoryBytes = Number(readFileSync(memoryPath, "utf8").trim());
    const cpuText = readFileSync(cpuPath, "utf8");
    const cpuSeconds = cpuPath.endsWith("cpu.stat")
      ? Number(/^usage_usec ([0-9]+)$/m.exec(cpuText)?.[1]) / 1e6 : Number(cpuText.trim()) / 1e9;
    if (!Number.isFinite(memoryBytes) || !Number.isFinite(cpuSeconds)) throw new Error("Invalid container resource metrics.");
    const throttledUsec = /^throttled_usec ([0-9]+)$/m.exec(cpuText);
    const throttledPeriods = /^nr_throttled ([0-9]+)$/m.exec(cpuText);
    const eventsPath = "/sys/fs/cgroup/memory.events";
    const events = existsSync(eventsPath) ? readFileSync(eventsPath, "utf8") : undefined;
    if (events !== undefined && (!/^oom [0-9]+$/m.test(events) || !/^oom_kill [0-9]+$/m.test(events))) {
      throw new Error("Invalid container OOM counters.");
    }
    return { memoryBytes, cpuSeconds,
      throttlingAvailable: !!throttledUsec, oomCountersAvailable: events !== undefined,
      ...(throttledUsec ? { throttledSeconds: Number(throttledUsec[1]) / 1e6 } : {}),
      ...(throttledPeriods ? { throttledPeriods: Number(throttledPeriods[1]) } : {}),
      ...(events !== undefined ? {
        oomEvents: Number(/^oom ([0-9]+)$/m.exec(events)?.[1]),
        oomKills: Number(/^oom_kill ([0-9]+)$/m.exec(events)?.[1]),
      } : {}),
    };
  };
}
