import { GetCommand, UpdateCommand, type DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

export interface TimeoutPolicy {
  maxTimeouts: 4;
  windowSeconds: 60;
}

export interface TimeoutEvent {
  jobId: string;
  workerId: string;
  completedAt: number;
}

export function isTimeoutPolicy(value: unknown): value is TimeoutPolicy {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === 2 && "maxTimeouts" in value && value.maxTimeouts === 4 &&
    "windowSeconds" in value && value.windowSeconds === 60;
}

function isTimeoutEvent(value: unknown): value is TimeoutEvent {
  return !!value && typeof value === "object" && "jobId" in value &&
    typeof value.jobId === "string" && /^signup-[0-9]{6}$/.test(value.jobId) &&
    "workerId" in value && typeof value.workerId === "string" && /^work-[0-9]{3}$/.test(value.workerId) &&
    "completedAt" in value && typeof value.completedAt === "number" &&
    Number.isSafeInteger(value.completedAt) && value.completedAt > 0;
}

export function timeoutBreach(events: TimeoutEvent[], policy: TimeoutPolicy): TimeoutEvent[] | undefined {
  const ordered = [...events].sort((a, b) => a.completedAt - b.completedAt);
  let first = 0;
  for (let last = 0; last < ordered.length; last++) {
    while (ordered[last].completedAt - ordered[first].completedAt >= policy.windowSeconds * 1000) first++;
    if (last - first + 1 > policy.maxTimeouts) return ordered.slice(first, last + 1);
  }
}

export async function recordSessionTimeout(
  dynamo: DynamoDBDocumentClient, table: string, runId: string,
  policy: TimeoutPolicy, event: TimeoutEvent,
): Promise<boolean> {
  if (!isTimeoutPolicy(policy) || !isTimeoutEvent(event)) throw new Error("Invalid timeout event or policy.");
  for (let attempt = 0; attempt < 12; attempt++) {
    const options = { abortSignal: AbortSignal.timeout(15_000) };
    const { Item } = await dynamo.send(new GetCommand({
      TableName: table, Key: { runId, record: "META" }, ConsistentRead: true,
    }), options);
    if (!Item || typeof Item.state !== "string") throw new Error("Run metadata unavailable for timeout policy.");
    if (Item.state !== "TESTING") return Item.capacityOutcome === "TIMEOUT_LIMIT_EXCEEDED";
    const revision: unknown = Item.timeoutRevision ?? 0;
    const stored: unknown = Item.timeoutEvents ?? [];
    if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0 ||
      !Array.isArray(stored) || !stored.every(isTimeoutEvent)) throw new Error("Invalid durable timeout window.");
    if (stored.some((entry) => entry.jobId === event.jobId)) return false;
    // Retain the bounded probe's full timeout history so out-of-order reports remain correct.
    const events = [...stored, event];
    const breach = timeoutBreach(events, policy);
    const stoppedAt = Date.now();
    try {
      await dynamo.send(new UpdateCommand({
        TableName: table, Key: { runId, record: "META" },
        ConditionExpression: "#state=:testing AND (attribute_not_exists(timeoutRevision) OR timeoutRevision=:revision)",
        UpdateExpression: "SET timeoutEvents=:events, timeoutRevision=:next" + (breach
          ? ", #state=:cleaning, cleanupNeeded=:yes, cleanupStatus=:pending, testValidity=:invalid, capacityOutcome=:outcome, timeoutThreshold=:threshold, firstFailure=if_not_exists(firstFailure,:failure)"
          : ""),
        ExpressionAttributeNames: { "#state": "state" },
        ExpressionAttributeValues: {
          ":testing": "TESTING", ":revision": revision, ":next": revision + 1, ":events": events,
          ...(breach ? {
            ":cleaning": "CLEANING", ":yes": true, ":pending": "IN_PROGRESS", ":invalid": "INVALID",
            ":outcome": "TIMEOUT_LIMIT_EXCEEDED",
            ":threshold": { ...policy, detectedAt: stoppedAt, events: breach },
            ":failure": { errorType: "TimeoutThresholdExceeded", stage: "timeout-policy",
              workerId: event.workerId, jobId: event.jobId, detectedAt: stoppedAt },
          } : {}),
        },
      }), options);
      return !!breach;
    } catch (error) {
      if (!(error instanceof Error) || error.name !== "ConditionalCheckFailedException") throw error;
      await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 5));
    }
  }
  throw new Error("Timeout window revision conflicts exhausted retries.");
}
