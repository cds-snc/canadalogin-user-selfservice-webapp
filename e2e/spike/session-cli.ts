import { randomUUID } from "node:crypto";
import { runSignupSession, signupEmailDomain } from "./signup-session";

async function main() {
  const args = process.argv.slice(2);
  const email = args.length === 0
    ? `signup+spike-${randomUUID()}@${signupEmailDomain}`
    : args.length === 1 ? args[0] : "";
  const result = await runSignupSession(email);
  console.log(JSON.stringify(result));
  process.exitCode = result.status === "success" ? 0 : 1;
}

main().catch(() => {
  console.error("Signup session failed before it could report a result.");
  process.exitCode = 1;
});
