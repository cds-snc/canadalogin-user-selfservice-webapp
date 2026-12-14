import { isTestAccount, type TestAccount } from "./signup-session";

export const credentialBatchSize = 20;
export const credentialBatchMaxBytes = 60 * 1024;
export const secretPrefix = "gc-signin-dev-browser-load";

export function batchIdForAccount(accountId: string) {
  if (!/^[0-9]{6}$/.test(accountId) || Number(accountId) < 1) throw new Error("Invalid account reference.");
  return `batch-${String(Math.floor((Number(accountId) - 1) / credentialBatchSize) + 1).padStart(6, "0")}`;
}

export function batchAccountIds(batchId: string, accountCount: number) {
  if (!/^batch-[0-9]{6}$/.test(batchId) || !Number.isSafeInteger(accountCount) || accountCount < 1 || accountCount > 999999) {
    throw new Error("Invalid credential batch bounds.");
  }
  const first = (Number(batchId.slice(6)) - 1) * credentialBatchSize + 1;
  if (first < 1 || first > accountCount) throw new Error("Credential batch is outside this run.");
  return Array.from({ length: Math.min(credentialBatchSize, accountCount - first + 1) }, (_, i) =>
    String(first + i).padStart(6, "0"));
}

export function batchSecretName(runId: string, batchId: string) {
  if (!/^[0-9a-f]{32}$/.test(runId) || !/^batch-[0-9]{6}$/.test(batchId) || Number(batchId.slice(6)) < 1) {
    throw new Error("Invalid credential batch reference.");
  }
  return `${secretPrefix}/${runId}/${batchId}`;
}

export function encodeCredentialBatch(
  runId: string, batchId: string, accountCount: number, accounts: Record<string, TestAccount>,
) {
  batchSecretName(runId, batchId);
  const expected = batchAccountIds(batchId, accountCount);
  if (Object.keys(accounts).length !== expected.length || expected.some((id) => !isTestAccount(accounts[id]))) {
    throw new Error("Credential batch is incomplete or invalid.");
  }
  const encoded = JSON.stringify({ version: 1, runId, batchId, accounts });
  if (Buffer.byteLength(encoded, "utf8") > credentialBatchMaxBytes) {
    throw new Error("Credential batch exceeds the 60 KiB payload limit.");
  }
  return encoded;
}

export function decodeCredentialBatch(encoded: string, runId: string, batchId: string, accountCount: number) {
  if (Buffer.byteLength(encoded, "utf8") > credentialBatchMaxBytes) throw new Error("Credential batch is too large.");
  const value: unknown = JSON.parse(encoded);
  if (
    !value || typeof value !== "object" ||
    !("version" in value) || value.version !== 1 ||
    !("runId" in value) || value.runId !== runId ||
    !("batchId" in value) || value.batchId !== batchId ||
    !("accounts" in value) || !value.accounts || typeof value.accounts !== "object"
  ) throw new Error("Credential batch does not match its reference.");
  const accounts: Record<string, TestAccount> = {};
  const source = value.accounts;
  const ids = batchAccountIds(batchId, accountCount);
  if (Object.keys(source).length !== ids.length) throw new Error("Credential batch has unexpected accounts.");
  for (const id of ids) {
    const account: unknown = Object.getOwnPropertyDescriptor(source, id)?.value;
    if (!isTestAccount(account)) throw new Error("Credential batch has an invalid account.");
    accounts[id] = account;
  }
  return accounts;
}
