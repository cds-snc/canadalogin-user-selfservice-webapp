import { expect, type Browser, type Response } from "@playwright/test";
import { openSessionBrowser, SessionDeadlineError } from "./session-browser";
import { IbmVerifyLoginPage } from "../pages/IbmVerifyLoginPage";
import { isTestAccount, signupOrigin, type TestAccount } from "./signup-session";
import { SessionTelemetry, safeErrorType, type ProgressReporter, type SessionMeasurements } from "./telemetry";

export interface SigninResult extends SessionMeasurements {
  status: "success" | "failure";
  email: string;
  userId: string;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  stage: string;
  error?: string;
  errorType?: string;
}

export async function runSigninSession(
  account: TestAccount, sharedBrowser?: Browser, onProgress?: ProgressReporter,
): Promise<SigninResult> {
  const started = Date.now();
  let session: Awaited<ReturnType<typeof openSessionBrowser>> | undefined;
  let stage = "credentials";
  const telemetry = new SessionTelemetry(stage, onProgress);
  const enter = async (next: string) => { stage = next; await telemetry.enter(next); };
  let status: SigninResult["status"] = "failure";
  let error: string | undefined;
  let errorType: string | undefined;
  try {
    if (!isTestAccount(account)) throw new Error("Invalid test account.");
    await enter("browser");
    session = await openSessionBrowser(signupOrigin, sharedBrowser);
    const { page, cdp } = await session.newPage();
    telemetry.watch(page, signupOrigin);
    const evidence = await telemetry.attachEvidence(page, cdp, signupOrigin);
    session.setBeforeClose(reason => telemetry.captureEvidence(reason));
    const operation = evidence.operation;
    let profileResponse: Response | undefined;
    page.on("response", (response) => {
      if (new URL(response.url()).pathname.endsWith("/v1/users/profile") && response.request().method() === "GET") {
        profileResponse = response;
      }
    });
    await cdp.send("WebAuthn.enable");
    const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2", transport: "internal", hasResidentKey: true,
        hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
      },
    });
    await cdp.send("WebAuthn.addCredential", { authenticatorId, credential: account.passkey });
    await enter("rp-navigation");
    await operation("rp.open", "navigation", 30_000, () => page.goto("/en"));
    await operation("rp.signin", "navigation", 20_000, () => page.getByRole("button", { name: "Sign in", exact: true }).click());
    await enter("password");
    await new IbmVerifyLoginPage(page).login(account.email, account.password, operation);
    await enter("passkey");
    await operation("passkey.continue", "navigation", 20_000, () => page.locator("#continue-button button").click());
    await enter("profile");
    await operation("profile.wait-for-url", "navigation", 30_000, () => page.waitForURL((url) => url.origin === signupOrigin));
    await operation("profile.wait-for-link", "assertion", 5_000, () => expect(page.getByRole("link", { name: "Personal information", exact: true })).toBeVisible());
    await operation("profile.wait-for-response", "assertion", 30_000, () => expect.poll(() => profileResponse?.status(), { timeout: 30_000 }).toBe(200));
    if (!profileResponse) throw new Error("No authenticated profile response.");
    expect(await profileResponse.json()).toMatchObject({ success: true, data: { id: account.userId, active: true } });
    status = "success";
    stage = "complete";
  } catch (cause) {
    telemetry.failed();
    errorType = safeErrorType(cause);
    error = `Sign-in failed during ${stage}; raw credential-bearing errors are suppressed.`;
  }
  if (session) {
    try {
      try { await telemetry.enter("cleanup"); } finally { await session.close(); }
    } catch (cleanupError) {
      status = "failure";
      telemetry.failed();
      errorType = safeErrorType(cleanupError);
      stage = cleanupError instanceof SessionDeadlineError ? "timeout" : "cleanup";
      error = stage === "timeout" ? "Sign-in exceeded its 240-second session deadline." : "Sign-in browser cleanup failed.";
    }
  }
  const completed = Date.now();
  return {
    status, email: account.email, userId: account.userId,
    startedAt: new Date(started).toISOString(), completedAt: new Date(completed).toISOString(),
    durationMs: completed - started, stage, ...(error ? { error } : {}),
    ...telemetry.snapshot(), ...(errorType ? { errorType } : {}),
  };
}
