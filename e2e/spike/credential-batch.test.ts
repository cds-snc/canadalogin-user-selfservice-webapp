import assert from "node:assert/strict";
import { test } from "node:test";
import { batchIdForAccount, credentialBatchMaxBytes, decodeCredentialBatch, encodeCredentialBatch } from "./credential-batch";

test("credential batches enforce references, membership and the exact 60 KiB limit", () => {
  const run = "a".repeat(32);
  const accounts = { "000001": {
    email: "signup+test@loadtest.dev.login-connexion.alpha.canada.ca", password: "fake-password", userId: "fake-user",
    passkey: { credentialId: "fake-id", privateKey: "fake-key", isResidentCredential: true, signCount: 0 },
  } };
  const encoded = encodeCredentialBatch(run, "batch-000001", 1, accounts);
  assert.equal(batchIdForAccount("000021"), "batch-000002");
  assert.deepEqual(decodeCredentialBatch(encoded, run, "batch-000001", 1), accounts);
  assert.throws(() => decodeCredentialBatch(encoded, "b".repeat(32), "batch-000001", 1));
  assert.throws(() => encodeCredentialBatch(run, "batch-000001", 1, {}));
  accounts["000001"].password += "x".repeat(credentialBatchMaxBytes - Buffer.byteLength(encoded));
  assert.equal(Buffer.byteLength(encodeCredentialBatch(run, "batch-000001", 1, accounts)), credentialBatchMaxBytes);
  accounts["000001"].password += "x";
  assert.throws(() => encodeCredentialBatch(run, "batch-000001", 1, accounts), /60 KiB/);
});
