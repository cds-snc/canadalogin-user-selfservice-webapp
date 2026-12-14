import { randomBytes } from "node:crypto";
import { DynamoDBClient, GetItemCommand } from "@aws-sdk/client-dynamodb";
import { expect, type Browser, type Response } from "@playwright/test";
import { openSessionBrowser, SessionDeadlineError } from "./session-browser";
import { fillWithoutLogging } from "../pages/IbmVerifyLoginPage";
import { IbmVerifySignupPage } from "../pages/IbmVerifySignupPage";
import { SessionTelemetry, safeErrorType, type ProgressReporter, type SessionMeasurements } from "./telemetry";
import { signupOrigin } from "./target";
export { signupOrigin } from "./target";

const otpClient = new DynamoDBClient({ region: "ca-central-1", maxAttempts: 3 });

async function waitForOtp(
  email: string, requestedAt: number, deadline: number,
): Promise<{ code: string; receivedAt: number; messageId?: string }> {
  while (Date.now() < deadline) {
    const { Item: row } = await otpClient.send(new GetItemCommand({
      TableName: "gc-signin-dev-signup-otp",
      Key: { email: { S: email } },
      ConsistentRead: true,
    }), { abortSignal: AbortSignal.timeout(15_000) }).catch(() => {
      throw Object.assign(new Error("Could not read the OTP store; AWS retries exhausted."), { name: "OtpStoreError" });
    });
    if (row) {
      const otp = row.otp?.S;
      const receivedAt = Number(row.receivedAt?.N);
      const expiresAt = Number(row.expiresAt?.N);
      if (
        row.email?.S !== email || !otp || !/^[0-9]{6}$/.test(otp) ||
        !Number.isFinite(receivedAt) || !Number.isFinite(expiresAt)
      ) {
        throw Object.assign(new Error("Unexpected DynamoDB OTP row shape."), { name: "OtpStoreError" });
      }
      if (receivedAt >= requestedAt && expiresAt > Date.now() / 1000) {
        return { code: otp, receivedAt, ...(row.messageId?.S ? { messageId: row.messageId.S } : {}) };
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw Object.assign(new Error("No fresh OTP received within 90 seconds."), { name: "OtpTimeoutError" });
}

export const signupEmailDomain = "loadtest.dev.login-connexion.alpha.canada.ca";

export type SignupStage =
  | "input" | "browser" | "registration" | "email-verification"
  | "rp-navigation" | "privacy" | "terms" | "names" | "otp-wait" | "otp-submit"
  | "password" | "passkey" | "completion" | "consent" | "profile" | "credential-storage" | "cleanup" | "timeout";

interface ResultBase {
  email: string;
  startedAt: string;
  completedAt: string;
  durationMs: number;
}

export type SignupResult = ResultBase & (
  | { status: "success"; userId: string; finalUrl: string; passkeyCount: number }
  | { status: "failure"; stage: SignupStage; error: string; errorType?: string }
);

export interface PasskeyCredential {
  credentialId: string;
  isResidentCredential: boolean;
  rpId?: string;
  privateKey: string;
  userHandle?: string;
  signCount: number;
}

export interface TestAccount {
  email: string;
  password: string;
  userId: string;
  passkey: PasskeyCredential;
}

export function isTestAccount(value: unknown): value is TestAccount {
  if (
    !value || typeof value !== "object" ||
    !("email" in value) || typeof value.email !== "string" ||
    !("password" in value) || typeof value.password !== "string" || !value.password ||
    !("userId" in value) || typeof value.userId !== "string" || !value.userId ||
    !("passkey" in value) || !value.passkey || typeof value.passkey !== "object"
  ) return false;
  const key = value.passkey;
  return "credentialId" in key && typeof key.credentialId === "string" && !!key.credentialId &&
    "privateKey" in key && typeof key.privateKey === "string" && !!key.privateKey &&
    "isResidentCredential" in key && typeof key.isResidentCredential === "boolean" &&
    "signCount" in key && typeof key.signCount === "number" && Number.isSafeInteger(key.signCount) && key.signCount >= 0 &&
    (!("rpId" in key) || typeof key.rpId === "string") &&
    (!("userHandle" in key) || typeof key.userHandle === "string");
}

const stageErrors: Record<SignupStage, string> = {
  input: "Supply a signup or signup+label address on the dev load-test email domain.",
  browser: "Could not initialize headless Chromium and its virtual authenticator.",
  registration: "Could not complete the initial registration screens.",
  "rp-navigation": "Could not navigate from the RP to registration.",
  privacy: "Could not complete the privacy screen.",
  terms: "Could not complete the terms screen.",
  names: "Could not submit the test name.",
  "email-verification": "Could not retrieve and submit a fresh email OTP.",
  "otp-wait": "Could not retrieve a fresh email OTP.",
  "otp-submit": "Could not submit the email OTP.",
  password: "Could not complete password creation.",
  passkey: "Could not enroll the virtual passkey.",
  completion: "Could not complete signup and skip optional recovery.",
  consent: "Could not complete OIDC consent and return to the staging RP.",
  profile: "Could not verify the authenticated dashboard and profile.",
  "credential-storage": "Could not persist the test account's credentials.",
  cleanup: "Could not close the signup browser.",
  timeout: "Signup exceeded its 240-second session deadline.",
};

export function isSignupResult(value: unknown): value is SignupResult {
  if (
    !value || typeof value !== "object" ||
    !("email" in value) || typeof value.email !== "string" ||
    !("startedAt" in value) || typeof value.startedAt !== "string" || !Number.isFinite(Date.parse(value.startedAt)) ||
    !("completedAt" in value) || typeof value.completedAt !== "string" || !Number.isFinite(Date.parse(value.completedAt)) ||
    !("durationMs" in value) || typeof value.durationMs !== "number" || !Number.isFinite(value.durationMs) || value.durationMs < 0 ||
    !("status" in value)
  ) return false;
  if (value.status === "success") {
    return "userId" in value && typeof value.userId === "string" && value.userId.trim().length > 0 &&
      "finalUrl" in value && typeof value.finalUrl === "string" &&
      value.finalUrl.startsWith(`${signupOrigin}/`) &&
      "passkeyCount" in value && value.passkeyCount === 1;
  }
  return value.status === "failure" &&
    "stage" in value && typeof value.stage === "string" && Object.hasOwn(stageErrors, value.stage) &&
    "error" in value && typeof value.error === "string" && value.error.length > 0 &&
    (!("errorType" in value) || typeof value.errorType === "string");
}

export async function runSignupSession(
  email: string,
  saveAccount?: (account: TestAccount) => Promise<void>,
  sharedBrowser?: Browser,
  onProgress?: ProgressReporter,
): Promise<SignupResult & SessionMeasurements> {
  const startedAt = Date.now();
  let stage: SignupStage = "input";
  const telemetry = new SessionTelemetry(stage, onProgress);
  const enter = async (next: SignupStage) => { stage = next; await telemetry.enter(next); };
  let session: Awaited<ReturnType<typeof openSessionBrowser>> | undefined;
  let outcome: Omit<Extract<SignupResult, { status: "success" }>, keyof ResultBase> |
    Omit<Extract<SignupResult, { status: "failure" }>, keyof ResultBase>;
  try {
    if (
      typeof email !== "string" ||
      !/^signup(?:\+[a-zA-Z0-9._-]+)?@loadtest\.dev\.login-connexion\.alpha\.canada\.ca$/.test(email)
    ) {
      throw new Error(stageErrors.input);
    }
    email = email.toLowerCase();
    await enter("browser");
    session = await openSessionBrowser(signupOrigin, sharedBrowser);
    const { page, cdp } = await session.newPage();
    telemetry.watch(page, signupOrigin);
    const evidence = await telemetry.attachEvidence(page, cdp, signupOrigin);
    session.setBeforeClose(reason => telemetry.captureEvidence(reason));
    const operation = evidence.operation;
    const password = `Spike-${randomBytes(18).toString("hex")}!2aA`;
    let profileResponse: Response | undefined;
    page.on("response", (response) => {
      if (new URL(response.url()).pathname.endsWith("/v1/users/profile") && response.request().method() === "GET") {
        profileResponse = response;
      }
    });
    await cdp.send("WebAuthn.enable");
    const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
    await new IbmVerifySignupPage(page).navigateToEmailEntry("Load", "Test", enter, operation);
    await operation("email.fill", "action", 20_000, () => fillWithoutLogging(page.getByRole("textbox", { name: "Email address", exact: true }), email));
    const requestedAt = Date.now();
    telemetry.otp = { requestedAt };
    await enter("email-verification");
    await operation("email.submit-and-navigation", "navigation", 20_000, () => page.getByRole("button", { name: "Continue", exact: true }).click());
    await operation("otp.wait-for-input", "assertion", 20_000, () => page.locator("#otp input, input#otp").waitFor({ state: "visible" }));
    const waitStartedAt = Date.now();
    const deadlineAt = waitStartedAt + 90_000;
    telemetry.otp = { requestedAt, waitStartedAt, deadlineAt };
    await enter("otp-wait");
    const { code, receivedAt, messageId } = await operation("otp.wait-for-receipt", "otp", 90_000, () => waitForOtp(email, requestedAt, deadlineAt));
    telemetry.otp = { ...telemetry.otp, receivedAt, observedAt: Date.now(), ...(messageId ? { messageId } : {}) };
    await enter("otp-submit");
    await operation("otp.fill", "action", 20_000, () => fillWithoutLogging(page.locator("#otp input, input#otp").first(), code));
    await operation("otp.submit-and-navigation", "navigation", 20_000, () => page.getByRole("button", { name: "Continue", exact: true }).click());
    await enter("password");
    const passwordInput = page.locator("input[name=password]");
    await operation("password.fill", "action", 20_000, () => fillWithoutLogging(passwordInput, password));
    await operation("password.submit-and-navigation", "navigation", 20_000, () => page.getByRole("button", { name: "Continue", exact: true }).click());
    await operation("password.wait-for-next-screen", "assertion", 30_000, () => expect(passwordInput).not.toBeVisible({ timeout: 30_000 }));
    await enter("passkey");
    const passkeyChoice = page.locator("input#fido2");
    await operation("passkey.select", "action", 20_000, () => passkeyChoice.press("Space"));
    await operation("passkey.assert-selected", "assertion", 5_000, () => expect(passkeyChoice).toBeChecked());
    await operation("passkey.continue", "navigation", 20_000, () => page.getByRole("button", { name: "Continue", exact: true }).click());
    await operation("passkey.start", "navigation", 20_000, () => page.locator("#continue-button button").click());
    await operation("passkey.create", "navigation", 20_000, () => page.locator("#create-passkey button").click());
    await operation("passkey.nickname", "action", 20_000, () => page.locator("#nickname input").fill("Load test passkey"));
    const { credentials } = await cdp.send("WebAuthn.getCredentials", { authenticatorId });
    expect(credentials).toHaveLength(1);
    await operation("passkey.verify", "navigation", 20_000, () => page.locator("#custom-verify-button button").click());
    await operation("passkey.wait-for-verification", "assertion", 30_000, () => expect(page.locator("#nickname input")).not.toBeVisible({ timeout: 30_000 }));
    await operation("recovery.wait-for-skip", "assertion", 30_000, () => expect(page.locator("#skip-enrollment-step2 a")).toBeVisible({ timeout: 30_000 }));
    await enter("completion");
    await operation("recovery.skip", "navigation", 20_000, () => page.locator("#skip-enrollment-step2 a").click());
    await operation("recovery.confirm-skip", "navigation", 20_000, () => page.locator("#skip-enrollment-step3 a").click());
    await operation("completion.wait-for-heading", "assertion", 5_000, () => expect(page.getByRole("heading", { name: "Your CanadaLogin is complete", exact: true })).toBeVisible());
    await enter("consent");
    await operation("completion.continue", "navigation", 20_000, () => page.getByRole("button", { name: "Continue", exact: true }).click());
    const consent = page.getByRole("heading", { name: /Information being shared with/ });
    const profileLink = page.getByRole("link", { name: "Personal information", exact: true });
    await operation("consent.wait-for-screen", "assertion", 30_000, () => expect(consent.or(profileLink)).toBeVisible({ timeout: 30_000 }));
    if (await consent.isVisible()) {
      await operation("consent.accept", "navigation", 20_000, () => page.getByRole("button", { name: "Continue", exact: true }).click());
    }
    await operation("profile.wait-for-url", "navigation", 30_000, () => page.waitForURL((url) => url.origin === signupOrigin));
    await enter("profile");
    await operation("profile.wait-for-link", "assertion", 5_000, () => expect(page.getByRole("link", { name: "Personal information", exact: true })).toBeVisible());
    await operation("profile.wait-for-response", "assertion", 30_000, () => expect.poll(() => profileResponse?.status(), { timeout: 30_000 }).toBe(200));
    if (!profileResponse) throw new Error("The RP did not fetch the authenticated profile.");
    const profile: unknown = await profileResponse.json();
    expect(profile).toMatchObject({
      success: true,
      data: {
        id: expect.stringMatching(/\S/),
        // The authenticated profile API masks the email's local part.
        userName: "si****@loadtest.dev.login-connexion.alpha.canada.ca",
        active: true,
        name: { givenName: "Load", familyName: "Test" },
      },
    });
    if (
      !profile || typeof profile !== "object" || !("data" in profile) ||
      !profile.data || typeof profile.data !== "object" || !("id" in profile.data) ||
      typeof profile.data.id !== "string" || !profile.data.id.trim()
    ) throw new Error(stageErrors.profile);
    if (saveAccount) {
      await enter("credential-storage");
      const exported = await cdp.send("WebAuthn.getCredentials", { authenticatorId });
      expect(exported.credentials).toHaveLength(1);
      await saveAccount({ email, password, userId: profile.data.id, passkey: exported.credentials[0] });
    }
    outcome = {
      status: "success",
      userId: profile.data.id,
      finalUrl: `${new URL(page.url()).origin}${new URL(page.url()).pathname}`,
      passkeyCount: credentials.length,
    };
  } catch (error) {
    // Playwright/AWS errors can include OTPs, passwords, tokens, or response bodies.
    telemetry.failed();
    outcome = { status: "failure", stage, error: stageErrors[stage], errorType: safeErrorType(error) };
  }
  if (session) {
    try {
      try { await enter("cleanup"); } finally { await session.close(); }
    } catch (error) {
      const cleanupStage = error instanceof SessionDeadlineError ? "timeout" : "cleanup";
      if (outcome.status === "success" || cleanupStage === "timeout") {
        telemetry.failed();
        outcome = { status: "failure", stage: cleanupStage, error: stageErrors[cleanupStage], errorType: safeErrorType(error) };
      } else {
        outcome.error += ` ${stageErrors[cleanupStage]}`;
      }
    }
  }
  const completedAt = Date.now();
  return {
    email,
    startedAt: new Date(startedAt).toISOString(),
    completedAt: new Date(completedAt).toISOString(),
    durationMs: completedAt - startedAt,
    ...telemetry.snapshot(),
    ...outcome,
  };
}
