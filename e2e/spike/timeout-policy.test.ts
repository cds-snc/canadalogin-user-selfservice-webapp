import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { isTimeoutPolicy, recordSessionTimeout, timeoutBreach, type TimeoutEvent } from "./timeout-policy";

const policy = { maxTimeouts: 4, windowSeconds: 60 } as const;
function event(index: number, completedAt = 100000 + index): TimeoutEvent {
  return { jobId: `signup-${String(index).padStart(6, "0")}`, workerId: `work-${String(index).padStart(3, "0")}`, completedAt };
}

test("the fifth distinct timeout breaches a rolling window, not a calendar minute", () => {
  assert.equal(isTimeoutPolicy(policy), true);
  assert.equal(isTimeoutPolicy({ ...policy, extra: true }), false);
  assert.equal(timeoutBreach([1, 2, 3, 4].map((n) => event(n)), policy), undefined);
  assert.equal(timeoutBreach([1, 2, 3, 4, 5].map((n) => event(n)), policy)?.length, 5);
  const acrossMinuteBoundary = [59000, 59500, 60500, 61000, 62000].map((at, i) => event(i + 1, at));
  assert.equal(timeoutBreach(acrossMinuteBoundary.reverse(), policy)?.length, 5);
  assert.equal(timeoutBreach([1000, 2000, 3000, 4000, 61000].map((at, i) => event(i + 1, at)), policy), undefined);
  assert.equal(timeoutBreach([1000, 2000, 3000, 4000, 60999].map((at, i) => event(i + 1, at)), policy)?.length, 5);
});

function harness() {
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region: "ca-west-1" }));
  let state: Record<string, unknown> = { state: "TESTING" };
  let conflicts = 0;
  let updates = 0;
  const conditional = () => Object.assign(new Error("Revision conflict"), { name: "ConditionalCheckFailedException" });
  mock.method(client, "send", async (command: unknown) => {
    if (command instanceof GetCommand) return { Item: structuredClone(state), $metadata: {} };
    if (!(command instanceof UpdateCommand)) throw new Error("Unexpected command");
    const values = command.input.ExpressionAttributeValues;
    assert.ok(values);
    if (conflicts-- > 0) throw conditional();
    if (state.state !== "TESTING" || (state.timeoutRevision ?? 0) !== values[":revision"]) throw conditional();
    updates++;
    state = { ...state, timeoutEvents: values[":events"], timeoutRevision: values[":next"] };
    if (values[":cleaning"]) {
      state = { ...state, state: values[":cleaning"], capacityOutcome: values[":outcome"],
        firstFailure: values[":failure"], timeoutThreshold: values[":threshold"] };
      assert.equal(values[":yes"], true);
      assert.equal(values[":pending"], "IN_PROGRESS");
    }
    return { $metadata: {} };
  });
  return { client, state: () => state, updates: () => updates, conflict: (n: number) => { conflicts = n; } };
}

test("concurrent workers share one durable, idempotent timeout threshold", async () => {
  const h = harness();
  try {
    const results = await Promise.all([1, 2, 3, 4, 5].map((n) =>
      recordSessionTimeout(h.client, "runs", "a".repeat(32), policy, event(n))));
    assert.equal(results.filter(Boolean).length, 1);
    assert.equal(h.state().state, "CLEANING");
    assert.equal(h.state().capacityOutcome, "TIMEOUT_LIMIT_EXCEEDED");
    assert.equal(h.updates(), 5);
    assert.equal(await recordSessionTimeout(h.client, "runs", "a".repeat(32), policy, event(5)), true);
    assert.equal(h.updates(), 5);
  } finally { h.client.destroy(); }
});

test("duplicate events, out-of-order reports and conditional retries do not lose timeouts", async () => {
  const h = harness();
  try {
    h.conflict(2);
    assert.equal(await recordSessionTimeout(h.client, "runs", "a".repeat(32), policy, event(3)), false);
    assert.equal(await recordSessionTimeout(h.client, "runs", "a".repeat(32), policy, event(3)), false);
    assert.equal(h.updates(), 1);
    for (const n of [1, 5, 2]) assert.equal(await recordSessionTimeout(h.client, "runs", "a".repeat(32), policy, event(n)), false);
    assert.equal(await recordSessionTimeout(h.client, "runs", "a".repeat(32), policy, event(4)), true);
    assert.equal(h.updates(), 5);
  } finally { h.client.destroy(); }
});

test("metadata failures and exhausted revision conflicts fail explicitly", async () => {
  const h = harness();
  try {
    h.conflict(12);
    await assert.rejects(recordSessionTimeout(h.client, "runs", "a".repeat(32), policy, event(1)), /exhausted retries/);
    mock.method(h.client, "send", async () => { throw new Error("DynamoDB unavailable"); });
    await assert.rejects(recordSessionTimeout(h.client, "runs", "a".repeat(32), policy, event(1)), /DynamoDB unavailable/);
  } finally { h.client.destroy(); }
});
