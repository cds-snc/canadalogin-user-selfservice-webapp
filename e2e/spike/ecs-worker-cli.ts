import { monitorEventLoopDelay } from "node:perf_hooks";
import { chromium, type Browser } from "@playwright/test";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { CreateSecretCommand, GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { batchSecretName, secretPrefix } from "./credential-batch";
import { isManifest, runWorker, WorkerFailure, type WorkerServices } from "./ecs-worker";
import { runSignupSession } from "./signup-session";
import { runSigninSession } from "./signin-session";
import { resourceReader, safeErrorType } from "./telemetry";
import { recordSessionTimeout } from "./timeout-policy";
import { closeBrowserWithEvidence } from "./session-browser";
import type { EvidenceSnapshot } from "./browser-evidence";

let startupStage = "configuration";

async function main() {
  const { RUN_TABLE: table, RUN_BUCKET: bucket, RUN_ID: runId, WORKER_ID: workerId, WORK_MANIFEST_KEY: key } = process.env;
  if (!table || !bucket || !runId || !workerId || !key || process.env.SECRET_PREFIX !== secretPrefix ||
    !/^[0-9a-f]{32}$/.test(runId) || !/^(preparation|work)-[0-9]{3}$/.test(workerId) ||
    key !== `runs/${runId}/${workerId}.json`) throw new Error("Invalid dev ECS worker configuration.");
  const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({ region: "ca-west-1", maxAttempts: 3 }));
  const s3 = new S3Client({ region: "ca-west-1", maxAttempts: 3 });
  const secrets = new SecretsManagerClient({ region: "ca-west-1", maxAttempts: 3 });
  const options = () => ({ abortSignal: AbortSignal.timeout(15_000) });
  startupStage = "manifest";
  const response = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }), options());
  if (!response.Body) throw new Error("No ECS worker manifest.");
  const manifest: unknown = JSON.parse(await response.Body.transformToString());
  if (!isManifest(manifest) || manifest.runId !== runId || manifest.workerId !== workerId) throw new Error("Invalid ECS worker manifest.");
  startupStage = "task-metadata";
  const metadataUri = process.env.ECS_CONTAINER_METADATA_URI_V4;
  if (!metadataUri || new URL(metadataUri).origin !== "http://169.254.170.2") throw new Error("ECS task metadata endpoint unavailable.");
  const metadataResponse = await fetch(`${metadataUri}/task`, { signal: AbortSignal.timeout(5000) });
  if (!metadataResponse.ok) throw new Error("Could not retrieve ECS task metadata.");
  const task: unknown = await metadataResponse.json();
  if (!task || typeof task !== "object" || !("TaskARN" in task) || typeof task.TaskARN !== "string" ||
    !/^arn:aws:ecs:ca-west-1:\d{12}:task\/[^/]+\/[0-9a-f]{32}$/.test(task.TaskARN)) throw new Error("Invalid ECS task ARN.");
  const taskArn = task.TaskARN;
  const workerRecord = `WORKER#${workerId}`;
  const activity = { activeSessions: 0, completedJobs: 0 };
  const log = (event: string, values: Record<string, unknown> = {}) => console.log(JSON.stringify({ event, runId, workerId, taskArn, ...values }));
  async function write(record: string, values: Record<string, unknown>, claim = false) {
    const entries = Object.entries(values);
    try {
      await dynamo.send(new UpdateCommand({
        TableName: table, Key: { runId, record },
        UpdateExpression: "SET " + entries.map((_, i) => `#k${i}=:v${i}`).join(", "),
        ExpressionAttributeNames: { ...Object.fromEntries(entries.map(([name], i) => [`#k${i}`, name])),
          ...(claim ? { "#status": "status" } : {}) },
        ExpressionAttributeValues: { ...Object.fromEntries(entries.map(([, value], i) => [`:v${i}`, value])),
          ...(claim ? { ":launching": "launching" } : {}) },
        ...(claim ? { ConditionExpression: "#status=:launching" } : {}),
      }), options());
    } catch (error) {
      log("metadata_write_failed", { record, errorType: safeErrorType(error) });
      throw error;
    }
  }
  const controller = new AbortController();
  let browser: Browser | undefined;
  let owned = false;
  let stopping = false;
  let browserClosing: Promise<void> | undefined;
  let closeEvidenceFailed = false;
  const savedEvidence = new Map<string, EvidenceSnapshot>();
  const cancel = (reason = new WorkerFailure("RunStopped", "run-state")) => {
    if (!controller.signal.aborted) {
      log("worker_failure", { errorType: reason.errorType, failureStage: reason.stage, failureJobId: reason.jobId });
      controller.abort(reason);
    }
    stopping = true;
    if (browser && !browserClosing) {
      browserClosing = closeBrowserWithEvidence(browser, "worker-shutdown").catch(error => {
        closeEvidenceFailed = true;
        log("pre_close_evidence_failed", { errorType: safeErrorType(error) });
      });
    }
  };
  const services: WorkerServices = {
    signal: controller.signal, cancel,
    async getRun() {
      const { Item } = await dynamo.send(new GetCommand({ TableName: table, Key: { runId, record: "META" }, ConsistentRead: true }), options());
      if (typeof Item?.state !== "string") throw new Error("Run metadata unavailable.");
      const startAt: unknown = Item[manifest.phase === "preparation" ? "preparationStartAt" : "workStartAt"];
      if (startAt !== undefined && (typeof startAt !== "number" || !Number.isSafeInteger(startAt))) throw new Error("Invalid run start timestamp.");
      return { state: Item.state, ...(typeof startAt === "number" ? { startAt } : {}) };
    },
    async start() {
      await write(workerRecord, { status: "booting", bootStage: "browser", bootingAt: Date.now(), taskArn }, true);
      owned = true;
      const started = performance.now();
      try {
        browser = await chromium.launch({ headless: true, timeout: 60_000 });
        browser.on("disconnected", () => {
          if (!stopping) cancel(new WorkerFailure("BrowserDisconnected", "browser"));
        });
        await write(workerRecord, { bootStage: "credentials", browserLaunchMs: Math.round(performance.now() - started) });
      } catch (error) {
        await services.workerStatus("failed", { errorType: safeErrorType(error) });
        throw error;
      }
    },
    async workerStatus(status, details = {}) {
      const values = { status, [`${status}At`]: Date.now(), ...details };
      await write(workerRecord, values);
      log("worker_status", values);
      if (status === "failed") {
        try {
          await dynamo.send(new UpdateCommand({
            TableName: table, Key: { runId, record: "META" },
            UpdateExpression: "SET #state=:cleaning, cleanupNeeded=:yes, testValidity=:invalid, cleanupStatus=:pending, firstFailure=if_not_exists(firstFailure,:failure)",
            ConditionExpression: "#state IN (:preparingBoot,:preparing,:testingBoot,:testing)",
            ExpressionAttributeNames: { "#state": "state" },
            ExpressionAttributeValues: {
              ":cleaning": "CLEANING", ":yes": true, ":invalid": "INVALID", ":pending": "IN_PROGRESS",
              ":preparingBoot": "PREPARING_BOOT", ":preparing": "PREPARING",
              ":testingBoot": "TESTING_BOOT", ":testing": "TESTING",
              ":failure": { workerId, errorType: details.errorType ?? "WorkerFailed",
                stage: details.failureStage ?? "startup", jobId: details.failureJobId ?? "", detectedAt: Date.now() },
            },
          }), options());
        } catch (error) {
          if (!(error instanceof Error) || error.name !== "ConditionalCheckFailedException") {
            log("run_failure_write_failed", { errorType: safeErrorType(error) });
            throw error;
          }
        }
      }
    },
    async claimJob(job, scheduledAt) {
      try {
        await dynamo.send(new PutCommand({
          TableName: table, ConditionExpression: "attribute_not_exists(runId)",
          Item: { runId, record: `JOB#${job.jobId}`, workerId, taskArn, action: job.action,
            status: "running", stage: "run-validation", claimedAt: Date.now(), scheduledAt,
            expiresAt: Math.floor(Date.now() / 1000) + 40 * 86400 },
        }), options());
        return true;
      } catch (error) {
        if (error instanceof Error && error.name === "ConditionalCheckFailedException") return false;
        throw error;
      }
    },
    async writeJob(job, result) {
      if (result.evidence && !savedEvidence.has(job.jobId)) {
        savedEvidence.set(job.jobId, { ...result.evidence, localHealth: {
          ...sample(), sampledAt: Date.now(),
          eventLoopP99Ms: lag.percentile(99) / 1e6, eventLoopMaxMs: lag.max / 1e6,
        } });
      }
      const values = { ...result,
        ...(savedEvidence.has(job.jobId) ? { evidence: savedEvidence.get(job.jobId) } : {}),
        lastProgressAt: Date.now() };
      await write(`JOB#${job.jobId}`, values);
      log("status" in result ? "session_result" : "previousStage" in result && result.previousStage === "evidence-checkpoint" ? "session_evidence" : "session_stage",
        { jobId: job.jobId, action: job.action, ...values });
      if ("status" in result) {
        for (const timing of result.httpRequests ?? []) {
          log("http_request", { jobId: job.jobId, action: job.action, ...timing });
        }
        savedEvidence.delete(job.jobId);
      }
    },
    async recordTimeout(job, completedAt) {
      if (!manifest.timeoutPolicy) throw new Error("Timeout policy unavailable.");
      const exceeded = await recordSessionTimeout(dynamo, table, runId, manifest.timeoutPolicy, {
        jobId: job.jobId, workerId, completedAt,
      });
      log("session_timeout_recorded", { jobId: job.jobId, completedAt, thresholdExceeded: exceeded });
      return exceeded;
    },
    async readBatch(batchId) {
      const value = await secrets.send(new GetSecretValueCommand({ SecretId: batchSecretName(runId, batchId) }), options());
      if (!value.SecretString) throw new Error("Credential batch unavailable.");
      return value.SecretString;
    },
    async saveBatch(batchId, encoded, count) {
      await secrets.send(new CreateSecretCommand({
        Name: batchSecretName(runId, batchId), SecretString: encoded, ClientRequestToken: `${runId}-${batchId}`,
        Tags: [{ Key: "RunId", Value: runId }, { Key: "Environment", Value: "dev" }],
      }), options());
      await dynamo.send(new PutCommand({ TableName: table, ConditionExpression: "attribute_not_exists(runId)",
        Item: { runId, record: `BATCH#${batchId}`, count, expiresAt: Math.floor(Date.now() / 1000) + 40 * 86400 } }), options());
    },
    signup: (email, save, progress) => runSignupSession(email, save, browser, progress),
    signin: (account, progress) => runSigninSession(account, browser, progress),
  };
  startupStage = "resource-metrics";
  const sample = resourceReader();
  let previous = { ...sample(), at: performance.now() };
  const lag = monitorEventLoopDelay({ resolution: 20 });
  lag.enable();
  const watchdog = setTimeout(() => {
    log("worker_deadline"); cancel(new WorkerFailure("WorkerDeadlineExceeded", "watchdog"));
    setTimeout(() => process.exit(124), 20_000).unref();
  }, Math.max(1, manifest.deadline - Date.now()));
  watchdog.unref();
  let heartbeatWork: Promise<void> | undefined;
  const heartbeat = setInterval(() => {
    if (heartbeatWork) return;
    heartbeatWork = (async () => {
      const run = await services.getRun();
      const expected = manifest.phase === "preparation" ? "PREPARING" : "TESTING";
      if (![expected, `${expected}_BOOT`].includes(run.state)) cancel();
      if (owned) {
        const current = { ...sample(), at: performance.now() };
        const health = { heartbeatAt: Date.now(), ...activity, memoryBytes: current.memoryBytes,
          throttlingAvailable: current.throttlingAvailable, oomCountersAvailable: current.oomCountersAvailable,
          ...(current.throttledSeconds !== undefined ? { throttledSeconds: current.throttledSeconds } : {}),
          ...(current.throttledPeriods !== undefined ? { throttledPeriods: current.throttledPeriods } : {}),
          ...(current.oomEvents !== undefined ? { oomEvents: current.oomEvents, oomKills: current.oomKills } : {}),
          activeContexts: browser?.contexts().length ?? 0,
          cpuCores: (current.cpuSeconds - previous.cpuSeconds) / ((current.at - previous.at) / 1000),
          eventLoopP99Ms: lag.percentile(99) / 1e6, eventLoopMaxMs: lag.max / 1e6 };
        previous = current; lag.reset();
        await write(workerRecord, health);
        log("worker_health", health);
      }
    })().catch((error) => {
      log("worker_telemetry_failed", { errorType: safeErrorType(error) });
      cancel(new WorkerFailure(safeErrorType(error), "worker-reporting"));
    })
      .finally(() => { heartbeatWork = undefined; });
  }, 5000);
  heartbeat.unref();
  const shutdown = () => cancel(new WorkerFailure("WorkerTerminated", "signal"));
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  try {
    startupStage = "worker";
    await runWorker(manifest, services, activity);
  } finally {
    clearTimeout(watchdog); clearInterval(heartbeat); lag.disable();
    await heartbeatWork;
    stopping = true;
    try {
      if (browserClosing) await browserClosing;
      else if (browser) await closeBrowserWithEvidence(browser, "worker-complete");
      if (closeEvidenceFailed) throw new WorkerFailure("EvidenceWriteError", "job-reporting");
    } finally {
      process.removeListener("SIGTERM", shutdown); process.removeListener("SIGINT", shutdown);
      dynamo.destroy(); s3.destroy(); secrets.destroy();
    }
  }
}

main().catch((error) => {
  console.error(JSON.stringify({ event: "worker_failed", stage: startupStage, errorType: safeErrorType(error),
    ...(/^[0-9a-f]{32}$/.test(process.env.RUN_ID ?? "") ? { runId: process.env.RUN_ID } : {}),
    ...(/^(preparation|work)-[0-9]{3}$/.test(process.env.WORKER_ID ?? "") ? { workerId: process.env.WORKER_ID } : {}),
  }));
  process.exitCode = 1;
});
