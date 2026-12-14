import { batchAccountIds, batchIdForAccount, decodeCredentialBatch, encodeCredentialBatch } from "./credential-batch";
import { signupEmailDomain, type TestAccount } from "./signup-session";
import { safeErrorType, type ProgressReporter, type SessionMeasurements, type SessionProgress } from "./telemetry";
import { isTimeoutPolicy, type TimeoutPolicy } from "./timeout-policy";

export interface Job {
  action: "provision" | "signup" | "signin";
  jobId: string;
  accountId: string;
  batchId: string;
  offsetSeconds: number;
}

export interface Manifest {
  version: 2;
  runId: string;
  phase: "preparation" | "work";
  workerId: string;
  accountCount: number;
  concurrency: number;
  maxStartDelayMs: number;
  bootDeadline: number;
  deadline: number;
  jobs: Job[];
  timeoutPolicy?: TimeoutPolicy;
}

export interface SessionResult extends Partial<SessionMeasurements> {
  status: "success" | "failure";
  durationMs: number;
  stage?: string;
  error?: string;
  errorType?: string;
}

export interface JobResult extends Partial<SessionMeasurements> {
  signupEmail?: string;
  action: Job["action"];
  status: "success" | "failure" | "dropped" | "interrupted";
  stage: string;
  scheduledAt: number;
  startedAt: number;
  completedAt: number;
  durationMs: number;
  startDelayMs: number;
  error: string;
  errorType: string;
  stageStartedAt?: number;
  failureCategory?: "authentication" | "framework" | "interrupted" | "capacity";
}

export class WorkerFailure extends Error {
  constructor(public readonly errorType: string, public readonly stage: string, public readonly jobId = "") {
    super("Load-generator failure; credential-bearing errors suppressed.");
  }
}

function frameworkSessionFailure(result: SessionResult) {
  return ["input", "browser", "credentials", "credential-storage", "cleanup"].includes(result.stage ?? "") ||
    ["LoadTestHeaderError", "OtpStoreError", "InternalServerError", "ServiceUnavailableException",
      "TypeError", "SyntaxError", "RangeError", "UnknownError", "OtherError"].includes(result.errorType ?? "") ||
    /^(AccessDenied|Throttling|ResourceNotFound|ResourceExists|ConditionalCheckFailed|CredentialsProvider|ExpiredToken|Validation|InternalServer|ServiceUnavailable|UnrecognizedClient|InvalidSignature).*Exception$/.test(result.errorType ?? "") ||
    result.errorType === "CredentialsProviderError";
}

export interface WorkerServices {
  signal: AbortSignal;
  cancel(reason?: WorkerFailure): void;
  getRun(): Promise<{ state: string; startAt?: number }>;
  start(): Promise<void>;
  workerStatus(status: "ready" | "running" | "complete" | "failed", details?: Record<string, string | number>): Promise<void>;
  claimJob(job: Job, scheduledAt: number): Promise<boolean>;
  writeJob(job: Job, result: Partial<JobResult> | SessionProgress): Promise<void>;
  recordTimeout?(job: Job, completedAt: number): Promise<boolean>;
  readBatch(batchId: string): Promise<string>;
  saveBatch(batchId: string, encoded: string, count: number): Promise<void>;
  signup(email: string, save?: (account: TestAccount) => Promise<void>, progress?: ProgressReporter): Promise<SessionResult>;
  signin(account: TestAccount, progress?: ProgressReporter): Promise<SessionResult>;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function isManifest(value: unknown): value is Manifest {
  if (
    !record(value) || value.version !== 2 ||
    typeof value.runId !== "string" || !/^[0-9a-f]{32}$/.test(value.runId) ||
    typeof value.phase !== "string" || !["preparation", "work"].includes(value.phase) ||
    typeof value.workerId !== "string" || !new RegExp(`^${value.phase}-[0-9]{3}$`).test(value.workerId) ||
    typeof value.accountCount !== "number" || !Number.isSafeInteger(value.accountCount) || value.accountCount < 0 || value.accountCount > 999999 ||
    typeof value.concurrency !== "number" || !Number.isInteger(value.concurrency) || value.concurrency < 1 || value.concurrency > 32 ||
    typeof value.maxStartDelayMs !== "number" || !Number.isFinite(value.maxStartDelayMs) || value.maxStartDelayMs < 1000 || value.maxStartDelayMs > 60000 ||
    typeof value.bootDeadline !== "number" || !Number.isSafeInteger(value.bootDeadline) ||
    typeof value.deadline !== "number" || !Number.isSafeInteger(value.deadline) ||
    !Array.isArray(value.jobs) ||
    ("timeoutPolicy" in value && (!isTimeoutPolicy(value.timeoutPolicy) || value.phase !== "work"))
  ) return false;
  const seen = new Set<string>();
  const batches = new Map<string, Set<string>>();
  let previousOffset = -1;
  for (const item of value.jobs) {
    if (
      !record(item) || typeof item.action !== "string" || !["provision", "signup", "signin"].includes(item.action) ||
      typeof item.jobId !== "string" || !new RegExp(`^${item.action}-[0-9]{6}$`).test(item.jobId) || Number(item.jobId.split("-")[1]) < 1 ||
      typeof item.accountId !== "string" || typeof item.batchId !== "string" ||
      typeof item.offsetSeconds !== "number" || !Number.isFinite(item.offsetSeconds) ||
      item.offsetSeconds < 0 || item.offsetSeconds < previousOffset || item.offsetSeconds > 23 * 3600 ||
      seen.has(item.jobId) ||
      (value.phase === "preparation" ? item.action !== "provision" : item.action === "provision")
      || ("timeoutPolicy" in value && item.action !== "signup")
    ) return false;
    previousOffset = item.offsetSeconds;
    seen.add(item.jobId);
    if (item.action === "signup") {
      if (item.accountId !== "" || item.batchId !== "") return false;
    } else {
      if (item.accountId !== item.jobId.split("-")[1] || Number(item.accountId) < 1 || Number(item.accountId) > value.accountCount) return false;
      if (item.batchId !== batchIdForAccount(item.accountId)) return false;
      const ids = batches.get(item.batchId) ?? new Set<string>();
      ids.add(item.accountId);
      batches.set(item.batchId, ids);
    }
  }
  if (value.phase === "preparation") {
    for (const [batchId, ids] of batches) {
      if (batchAccountIds(batchId, value.accountCount).some((id) => !ids.has(id))) return false;
    }
  }
  return true;
}

async function sleep(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    const aborted = () => { clearTimeout(timer); reject(new Error("Worker cancelled.")); };
    const timer = setTimeout(() => { signal.removeEventListener("abort", aborted); resolve(); }, ms);
    signal.addEventListener("abort", aborted, { once: true });
  });
}

export async function runWorker(
  manifest: Manifest, services: WorkerServices, activity = { activeSessions: 0, completedJobs: 0 },
) {
  if (!isManifest(manifest)) throw new Error("Invalid ECS worker manifest.");
  if (manifest.timeoutPolicy && !services.recordTimeout) throw new Error("Timeout-policy service unavailable.");
  const activeState = manifest.phase === "preparation" ? "PREPARING" : "TESTING";
  const bootState = `${activeState}_BOOT`;
  const credentials = new Map<string, Record<string, TestAccount>>();
  const pending = new Map<string, Record<string, TestAccount>>();
  const running = new Set<Promise<void>>();
  let fatal: WorkerFailure | undefined;
  let owned = false;

  function fail(error: WorkerFailure) {
    fatal ??= services.signal.reason instanceof WorkerFailure ? services.signal.reason : error;
    services.cancel(fatal);
  }

  async function assertActive() {
    services.signal.throwIfAborted();
    if ((await services.getRun()).state !== activeState) throw new WorkerFailure("RunStopped", "run-validation");
  }

  try {
    await services.start();
    owned = true;
    const preloadStarted = performance.now();
    // Fetch credentials before declaring readiness, outside the measured start window.
    if (manifest.phase === "work") {
      const batches = [...new Set(manifest.jobs.filter((job) => job.action === "signin").map((job) => job.batchId))];
      let index = 0;
      await Promise.all(Array.from({ length: Math.min(8, batches.length) }, async () => {
        while (index < batches.length) {
          services.signal.throwIfAborted();
          const batchId = batches[index++];
          credentials.set(batchId, decodeCredentialBatch(
            await services.readBatch(batchId), manifest.runId, batchId, manifest.accountCount,
          ));
        }
      }));
    }
    await services.workerStatus("ready", {
      preloadDurationMs: Math.round(performance.now() - preloadStarted), cachedBatches: credentials.size,
    });
    let startAt: number;
    while (true) {
      services.signal.throwIfAborted();
      const run = await services.getRun();
      if (run.state === activeState && run.startAt !== undefined) {
        startAt = run.startAt;
        break;
      }
      if (run.state !== bootState || Date.now() > manifest.bootDeadline) throw new Error("Worker readiness barrier failed.");
      await sleep(500, services.signal);
    }
    await services.workerStatus("running");

    async function execute(job: Job, scheduledAt: number) {
      if (!await services.claimJob(job, scheduledAt)) throw new Error("Single-use job was already claimed.");
      const signupEmail = `signup+spike-${manifest.runId}-${job.jobId}@${signupEmailDomain}`;
      const identity = job.action === "signin" ? {} : { signupEmail };
      let stage = "run-validation";
      let status: JobResult["status"] = "failure";
      let startedAt = Date.now();
      let durationMs = 0;
      let error = "";
      let errorType = "";
      let measurements: Partial<SessionMeasurements> = {};
      let failure: WorkerFailure | undefined;
      let failureCategory: JobResult["failureCategory"];
      try {
        await assertActive();
        startedAt = Date.now();
        if (job.action !== "provision" && startedAt - scheduledAt > manifest.maxStartDelayMs) {
          status = "dropped";
          stage = "schedule";
          error = "Missed start window; no catch-up authentication was attempted.";
          errorType = "MissedStartWindow";
          failureCategory = "capacity";
        } else {
          stage = job.action === "signin" ? "credentials" : "signup";
          await services.writeJob(job, { ...identity, stage, startedAt, startDelayMs: Math.max(0, startedAt - scheduledAt) });
          const progress: ProgressReporter = async (value) => {
            // Pre-close evidence must remain writable after the run is stopped.
            stage = value.stage;
            try {
              await services.writeJob(job, value);
            } catch (cause) {
              fail(new WorkerFailure(safeErrorType(cause), "job-reporting", job.jobId));
              throw services.signal.reason;
            }
          };
          const account = credentials.get(job.batchId)?.[job.accountId];
          let exportedAccount: TestAccount | undefined;
          if (job.action === "signin" && !account) throw new Error("Account reference not available.");
          const result = job.action === "signin" && account
            ? await services.signin(account, progress)
            : await services.signup(signupEmail, job.action === "provision"
              ? async (value) => {
                if (exportedAccount) throw new Error("Duplicate account credential.");
                exportedAccount = value;
              } : undefined, progress);
          status = result.status;
          durationMs = result.durationMs;
          stage = result.status === "success" ? "complete" : result.stage ?? job.action;
          measurements = {
            ...(result.evidence ? { evidence: result.evidence } : {}),
            ...(result.otp ? { otp: result.otp } : {}),
            ...(result.stageDurationsMs ? { stageDurationsMs: result.stageDurationsMs } : {}),
            ...(result.diagnostics ? { diagnostics: result.diagnostics } : {}),
            ...(result.networkCounts ? { networkCounts: result.networkCounts } : {}),
            ...(result.httpTimings ? { httpTimings: result.httpTimings } : {}),
            ...(result.httpRequests ? { httpRequests: result.httpRequests } : {}),
            ...(result.httpRequestsOmitted !== undefined ? { httpRequestsOmitted: result.httpRequestsOmitted } : {}),
            ...(result.failureStage ? { failureStage: result.failureStage } : {}),
          };
          errorType = result.errorType ?? "";
          if (status === "failure") {
            error = `Authentication failed during ${stage}; raw errors suppressed.`;
            failureCategory = frameworkSessionFailure(result) ? "framework" : "authentication";
            if (job.action === "provision" || failureCategory === "framework") {
              failure = new WorkerFailure(errorType || "AuthenticationFailed", stage, job.jobId);
            }
          }
          if (job.action === "provision" && status === "success") {
            if (!exportedAccount) throw new Error("Signup did not export credentials.");
            const batch = pending.get(job.batchId) ?? {};
            if (batch[job.accountId]) throw new Error("Duplicate account credential.");
            batch[job.accountId] = exportedAccount;
            pending.set(job.batchId, batch);
            if (Object.keys(batch).length === batchAccountIds(job.batchId, manifest.accountCount).length) {
              stage = "credential-storage";
              await services.writeJob(job, { stage, stageStartedAt: Date.now() });
              const storageStarted = performance.now();
              const encoded = encodeCredentialBatch(manifest.runId, job.batchId, manifest.accountCount, batch);
              pending.delete(job.batchId);
              await assertActive();
              await services.saveBatch(job.batchId, encoded, Object.keys(batch).length);
              measurements.stageDurationsMs = {
                ...measurements.stageDurationsMs,
                "batch-storage": Math.round(performance.now() - storageStarted),
              };
              stage = "complete";
            }
          }
        }
      } catch (cause) {
        status = "failure";
        errorType = safeErrorType(cause);
        error = `Job failed during ${stage}; raw credential-bearing errors suppressed.`;
        failure = cause instanceof WorkerFailure ? cause : new WorkerFailure(errorType, stage, job.jobId);
        failureCategory = "framework";
      }
      if (services.signal.aborted && services.signal.reason instanceof WorkerFailure &&
        services.signal.reason.jobId === job.jobId) {
        failure = services.signal.reason;
        status = "failure";
        failureCategory = "framework";
        errorType = failure.errorType;
        stage = failure.stage;
        error = "Load-generator failure; credential-bearing errors suppressed.";
      } else if (services.signal.aborted) {
        status = "interrupted";
        failureCategory = "interrupted";
        failure = undefined;
        errorType = "WorkerStopped";
        error = "Session interrupted by worker/run shutdown; not an independent authentication failure.";
        durationMs = Date.now() - startedAt;
      } else if (failure) {
        failureCategory ??= "framework";
      }
      const completedAt = Date.now();
      await services.writeJob(job, {
        ...identity, action: job.action, status, stage, scheduledAt, startedAt, completedAt, durationMs,
        startDelayMs: Math.max(0, startedAt - scheduledAt), error, errorType, ...measurements,
        ...(failureCategory ? { failureCategory } : {}),
      });
      activity.completedJobs++;
      if (manifest.timeoutPolicy && services.recordTimeout && !services.signal.aborted && status === "failure" &&
        failureCategory === "authentication" &&
        ["TimeoutError", "SessionDeadlineError", "OtpTimeoutError"].includes(errorType)) {
        if (await services.recordTimeout(job, completedAt)) {
          throw new WorkerFailure("TimeoutThresholdExceeded", "timeout-policy", job.jobId);
        }
      }
      if (failure) throw failure;
    }

    for (const job of manifest.jobs) {
      services.signal.throwIfAborted();
      if (fatal) throw fatal;
      const scheduledAt = startAt + job.offsetSeconds * 1000;
      while (Date.now() < scheduledAt) await sleep(Math.min(500, scheduledAt - Date.now()), services.signal);
      while (running.size >= manifest.concurrency &&
        (manifest.phase === "preparation" || Date.now() <= scheduledAt + manifest.maxStartDelayMs)) {
        await Promise.race([...running, sleep(100, services.signal)]);
        if (fatal) throw fatal;
      }
      if (Date.now() > manifest.deadline) throw new Error("Run deadline exceeded.");
      const promise = execute(job, scheduledAt).catch((cause) => {
        fail(cause instanceof WorkerFailure ? cause : new WorkerFailure(safeErrorType(cause), "job-reporting", job.jobId));
      }).finally(() => { running.delete(promise); activity.activeSessions = running.size; });
      running.add(promise);
      activity.activeSessions = running.size;
    }
    await Promise.all(running);
    services.signal.throwIfAborted();
    if (fatal || pending.size) throw new Error("Worker could not complete all credential batches.");
    await services.workerStatus("complete");
  } catch (error) {
    fail(error instanceof WorkerFailure ? error : new WorkerFailure(safeErrorType(error), owned ? "worker" : "startup"));
    await Promise.all(running);
    if (owned && fatal) await services.workerStatus("failed", {
      errorType: fatal.errorType, failureStage: fatal.stage, failureJobId: fatal.jobId,
    });
    throw fatal;
  } finally {
    credentials.clear();
    pending.clear();
  }
}
