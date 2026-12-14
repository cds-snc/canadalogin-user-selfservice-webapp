import { execFile } from "node:child_process";
import { join } from "node:path";
import { isSignupResult, type SignupResult } from "./signup-session";

interface SessionReport {
  email?: string;
  status: "success" | "failure";
  result?: SignupResult;
  error?: string;
}

function invokeSession(): Promise<SessionReport> {
  return new Promise((resolve) => {
    execFile(process.execPath, [join(__dirname, "session-cli.js")], {
      timeout: 240_000,
      maxBuffer: 1024 * 1024,
    }, (error, stdout) => {
      try {
        const result: unknown = JSON.parse(stdout);
        if (
          !isSignupResult(result) ||
          (result.status === "success" && error)
        ) {
          throw new Error("Invalid session result.");
        }
        resolve({ email: result.email, status: result.status, result });
      } catch {
        resolve({
          status: "failure",
          error: error?.killed
            ? "Signup session exceeded its 240-second process deadline."
            : "Signup session exited without a valid result.",
        });
      }
    });
  });
}

async function main() {
  const args = process.argv.slice(2);
  const [countText = "1", concurrencyText = countText] = args;
  const count = Number(countText);
  const concurrency = Number(concurrencyText);
  if (
    args.length > 2 || !/^[1-9][0-9]*$/.test(countText) ||
    !/^[1-9][0-9]*$/.test(concurrencyText) ||
    !Number.isSafeInteger(count) || !Number.isSafeInteger(concurrency)
  ) {
    throw new Error("Usage: npm run test:signup-spike -- [total-signups] [concurrency], both positive integers.");
  }
  const startedAt = Date.now();
  const results: SessionReport[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(count, concurrency) }, async () => {
    while (next < count) {
      next++;
      results.push(await invokeSession());
    }
  }));
  const succeeded = results.filter((result) => result.status === "success").length;
  console.log(JSON.stringify({
    requested: count,
    concurrency: Math.min(count, concurrency),
    succeeded,
    failed: count - succeeded,
    durationMs: Date.now() - startedAt,
    results,
  }));
  process.exitCode = succeeded === count ? 0 : 1;
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
