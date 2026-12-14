import assert from "node:assert/strict";
import { test } from "node:test";
import { batchIdForAccount } from "./credential-batch";
import { isManifest,runWorker,WorkerFailure,type Manifest,type WorkerServices,type JobResult } from "./ecs-worker";
import { SessionTelemetry } from "./telemetry";

function manifest(phase: Manifest["phase"]): Manifest {
  return {
    version: 2,runId: "a".repeat(32),phase,workerId: `${phase}-001`,accountCount: 21,
    concurrency: 20,maxStartDelayMs: 5000,bootDeadline: Date.now()+1000,deadline: Date.now()+10000,
    jobs: Array.from({ length: 21 },(_,i) => {
      const id=String(i+1).padStart(6,"0");
      const action=phase==="preparation"? "provision":"signin";
      return { action,jobId: `${action}-${id}`,accountId: id,batchId: batchIdForAccount(id),offsetSeconds: 0 };
    }),
  };
}

test("pooled workers write batches once, preload before readiness and persist live stages",async () => {
  const batches=new Map<string,string>();
  const events: string[]=[];
  const results: unknown[]=[];
  const controller=new AbortController();
  let input=manifest("preparation");
  assert.ok(isManifest({ ...input,concurrency: 32 }));
  assert.equal(isManifest({ ...input,concurrency: 33 }),false);
  const service: WorkerServices={
    signal: controller.signal,cancel: () => controller.abort(),start: async () => { },
    getRun: async () => ({ state: input.phase==="preparation"? "PREPARING":"TESTING",startAt: Date.now()-10 }),
    workerStatus: async (status) => { events.push(status); },
    claimJob: async () => true,
    writeJob: async (_,result) => { results.push(result); },
    readBatch: async (id) => {
      events.push("read");
      const value=batches.get(id);
      if(!value) throw new Error("Missing test batch.");
      return value;
    },
    saveBatch: async (id,encoded) => { assert.equal(batches.has(id),false); batches.set(id,encoded); },
    signup: async (_,save) => {
      await save?.({
        email: "signup+test@loadtest.dev.login-connexion.alpha.canada.ca",password: "fake-password",userId: "fake-user",
        passkey: { credentialId: "fake-id",privateKey: "fake-key",isResidentCredential: true,signCount: 0 },
      });

      return { status: "success",durationMs: 1 };
    },
    signin: async (_,progress) => {
      const telemetry=new SessionTelemetry("browser",progress);
      await telemetry.enter("profile");
      return { status: "success",durationMs: 1,email: "fake-email",userId: "fake-user",...telemetry.snapshot() };
    },
  };
  await runWorker(input,service);
  assert.equal(batches.size,2);
  events.length=0; results.length=0;
  input=manifest("work");
  await runWorker(input,service);
  assert.deepEqual(events.slice(0,3),["read","read","ready"]);
  assert.equal(results.filter((value) => typeof value==="object"&&value!==null&&"status" in value).length,21);
  assert.ok(JSON.stringify(results).includes('"previousStage":"browser"'));
  for(const sensitive of ["fake-password","fake-key","fake-email","fake-user"]) {
    assert.equal(JSON.stringify(results).includes(sensitive),false);
  }
  assert.equal(events.at(-1),"complete");
});

function failureHarness(phase: Manifest["phase"]="work") {
  const input=manifest(phase);
  input.accountCount=phase==="preparation"? 2:0;
  input.jobs=input.jobs.slice(0,2).map((job,index) => phase==="preparation"? job:({
    ...job,action: "signup",jobId: `signup-00000${index+1}`,accountId: "",batchId: "",
  }));
  const controller=new AbortController();
  const results=new Map<string,Partial<JobResult>>();
  const statuses: { status: string; details?: Record<string,string|number> }[]=[];
  let calls=0;
  const services: WorkerServices={
    signal: controller.signal,cancel: (reason) => { if(!controller.signal.aborted) controller.abort(reason); },
    getRun: async () => ({ state: phase==="work"? "TESTING":"PREPARING",startAt: Date.now()-10 }),
    start: async () => { },
    workerStatus: async (status,details) => { statuses.push({ status,details }); },
    claimJob: async () => true,
    writeJob: async (job,result) => { results.set(job.jobId,result); },
    readBatch: async () => { throw new Error("Missing test credential batch."); },
    saveBatch: async () => { throw new Error("Unexpected test credential write."); },
    signup: async () => { calls++; return { status: "failure",stage: "password",errorType: "TimeoutError",durationMs: 1 }; },
    signin: async () => { throw new Error("Unexpected test sign-in."); },
  };
  return { input,services,results,statuses,calls: () => calls };
}

test("isolated measured authentication failures continue without retries",async () => {
  const h=failureHarness();
  await runWorker(h.input,h.services);
  assert.equal(h.calls(),2);
  assert.equal(h.statuses.at(-1)?.status,"complete");
  assert.equal(h.services.signal.aborted,false);
  assert.ok([...h.results.values()].every((r) => r.status==="failure"&&r.failureCategory==="authentication"));
});

test("signup identity is durable before browser execution and retained with OTP timeout evidence", async () => {
  const h = failureHarness();
  const emails = new Set<string>();
  const otp = { requestedAt: 1700000000000, waitStartedAt: 1700000000500, deadlineAt: 1700000090500 };
  h.services.signup = async (email) => {
    const result = [...h.results.values()].find(r => r.signupEmail === email);
    assert.ok(result && result.stage === "signup");
    assert.ok(email.startsWith(`signup+spike-${h.input.runId}-signup-`));
    assert.ok(email.split("@")[0].length <= 64);
    emails.add(email);
    return { status: "failure", stage: "otp-wait", errorType: "OtpTimeoutError", durationMs: 90000, otp };
  };
  await runWorker(h.input, h.services);
  assert.equal(emails.size, 2);
  for (const [jobId, result] of h.results) {
    assert.equal(result.signupEmail, `signup+spike-${h.input.runId}-${jobId}@loadtest.dev.login-connexion.alpha.canada.ca`);
    assert.equal(result.errorType, "OtpTimeoutError");
    assert.deepEqual(result.otp, otp);
  }
});

test("probe records only authentication timeouts after durable results and stops at the global limit", async () => {
  const h = failureHarness();
  h.input.timeoutPolicy = { maxTimeouts: 4, windowSeconds: 60 };
  h.input.concurrency = 1;
  const reported: string[] = [];
  h.services.recordTimeout = async (job, completedAt) => {
    assert.equal(h.results.get(job.jobId)?.status, "failure");
    assert.equal(h.results.get(job.jobId)?.completedAt, completedAt);
    reported.push(job.jobId);
    return reported.length === 2;
  };
  await assert.rejects(runWorker(h.input, h.services), WorkerFailure);
  assert.equal(reported.length, 2);
  assert.equal(h.statuses.at(-1)?.details?.errorType, "TimeoutThresholdExceeded");
  assert.ok([...h.results.values()].every((r) => r.status === "failure" && r.failureCategory === "authentication"));
});

test("probe ignores non-timeout authentication failures but preserves framework aborts", async () => {
  for (const errorType of ["Error", "SessionDeadlineError", "OtpTimeoutError", "OtpStoreError"]) {
    const h = failureHarness();
    h.input.timeoutPolicy = { maxTimeouts: 4, windowSeconds: 60 };
    let timeouts = 0;
    h.services.recordTimeout = async () => { timeouts++; return false; };
    h.services.signup = async () => ({ status: "failure", stage: "password", errorType, durationMs: 1 });
    if (errorType === "OtpStoreError") await assert.rejects(runWorker(h.input, h.services), WorkerFailure);
    else await runWorker(h.input, h.services);
    assert.equal(timeouts, ["SessionDeadlineError", "OtpTimeoutError"].includes(errorType) ? 2 : 0);
  }
});

test("timeout policy is opt-in, signup-only and requires a durable policy service", async () => {
  const h = failureHarness();
  h.input.timeoutPolicy = { maxTimeouts: 4, windowSeconds: 60 };
  assert.equal(isManifest(h.input), true);
  assert.equal(isManifest({ ...h.input, timeoutPolicy: { maxTimeouts: 5, windowSeconds: 60 } }), false);
  assert.equal(isManifest({ ...manifest("preparation"), timeoutPolicy: h.input.timeoutPolicy }), false);
  assert.equal(isManifest({ ...manifest("work"), timeoutPolicy: h.input.timeoutPolicy }), false);
  await assert.rejects(runWorker(h.input, h.services), /service unavailable/);
});

test("preparation preserves the first failure and interrupts siblings without retrying",async () => {
  const h=failureHarness("preparation");
  let entered=0;
  let release: (() => void)|undefined;
  const bothEntered=new Promise<void>((resolve) => { release=resolve; });
  h.services.signup=async () => {
    const first=entered++===0;
    if(entered===2) release?.();
    await bothEntered;
    if(first) return { status: "failure",stage: "password",errorType: "TimeoutError",durationMs: 1 };
    await new Promise<void>((resolve) => h.services.signal.addEventListener("abort",() => resolve(),{ once: true }));
    return { status: "failure",stage: "otp-wait",errorType: "Error",durationMs: 1 };
  };
  await assert.rejects(runWorker(h.input,h.services),WorkerFailure);
  assert.equal(entered,2);
  assert.equal(h.results.get("provision-000001")?.status,"failure");
  assert.equal(h.results.get("provision-000002")?.status,"interrupted");
  assert.deepEqual(h.statuses.at(-1)?.details,{
    errorType: "TimeoutError",failureStage: "password",failureJobId: "provision-000001",
  });
});

test("missed measured arrivals are reported and the remaining schedule continues",async () => {
  const h=failureHarness();
  h.input.jobs[1].offsetSeconds=10;
  h.services.getRun=async () => ({ state: "TESTING",startAt: Date.now()-10000 });
  await runWorker(h.input,h.services);
  assert.equal(h.results.get("signup-000001")?.status,"dropped");
  assert.equal(h.results.get("signup-000001")?.failureCategory,"capacity");
  assert.equal(h.results.get("signup-000002")?.status,"failure");
  assert.equal(h.calls(),1);
  assert.equal(h.statuses.at(-1)?.status,"complete");
  assert.equal(h.services.signal.aborted,false);
});

test("credential, reporting and browser failures invalidate the worker",async () => {
  for(const kind of ["credential","reporting","browser","otp-store","header"] as const) {
    const h=failureHarness();
    if(kind==="credential") {
      h.input=manifest("work");
    } else if(kind==="reporting") {
      h.services.writeJob=async () => { throw new Error("Simulated metadata outage."); };
    } else {
      h.services.signup=async () => {
        if(kind==="browser") {
          h.services.cancel(new WorkerFailure("BrowserDisconnected","browser"));
        }
        return {
          status: "failure",stage: "password",
          errorType: kind==="otp-store"? "OtpStoreError":"LoadTestHeaderError",durationMs: 1
        };
      };
    }
    await assert.rejects(runWorker(h.input,h.services),WorkerFailure,kind);
    assert.equal(h.statuses.at(-1)?.status,"failed",kind);
    assert.equal(h.services.signal.aborted,true,kind);
    assert.notEqual(h.statuses.at(-1)?.details?.errorType,undefined,kind);
    if(kind==="browser") assert.equal(h.statuses.at(-1)?.details?.errorType,"BrowserDisconnected");
  }
});
