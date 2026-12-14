# End-to-end tests (Playwright)

Browser tests that run against a deployed (or locally running) self-service frontend + backend, signing in through IBM Verify with dedicated test accounts.

This package is separate from `frontend/` on purpose: the frontend's Vitest browser mode also depends on Playwright, and keeping E2E dependencies here avoids version coupling and keeps them out of the app build.

## Layout

```
e2e/
├── playwright.config.ts
├── pages/              # Page objects (one class per screen)
│   └── components/     # Sections shared by several screens
├── support/            # env, test users, i18n copy, API and navigation helpers
├── ci/                 # CI workflow scaffold (not enabled yet; see "CI")
└── tests/
    ├── auth.setup.ts   # signs in, opens /en/profile from the dashboard, checks Identity details, saves the session
    └── idv/            # IDV journeys
```

Assertions use the frontend's own translation files (`frontend/src/i18n/locales`) through `support/i18n.ts`, so copy changes don't break tests.

## Prerequisites

- The target frontend must have the IDV routes enabled (`VITE_ENVIRONMENT=dev` or `test`).
- Test users must not be prompted for OTP/MFA. In dev/test tenants, add them to an MFA-exempt group (e.g. `MFA_Exempt`) that the self-service app's access policy allows without MFA, rather than removing the policy for everyone.
- Two test users in the target IBM Verify tenant:
  - **User A** (`E2E_PROVEN_USER_*`) has completed fake ID proofing.
  - **User B** (`E2E_UNPROVEN_USER_*`) has no ID proofing data. The tests assume this and don't reset it, so don't use this account to complete ID proofing.

## Environment variables

Set these in your shell, in CI secrets, or in an untracked `e2e/.env` file (git-ignored, loaded automatically).

| Variable                                | Required                             | Description                                                                 |
| --------------------------------------- | ------------------------------------ | --------------------------------------------------------------------------- |
| `E2E_BASE_URL`                          | No (default `http://localhost:3000`) | Frontend URL, e.g. `https://local.dev.login-connexion.alpha.canada.ca:3000` |
| `E2E_API_URL`                           | No (default `http://localhost:8000`) | Backend URL; must match the frontend's `VITE_BACKEND_API_URL`               |
| `E2E_IGNORE_HTTPS_ERRORS`               | No                                   | `true` for self-signed local certificates                                   |
| `E2E_TIMEZONE`                          | No (default `America/Toronto`)       | Browser timezone, also used to compute expected dates                       |
| `E2E_PROVEN_USER_EMAIL` / `_PASSWORD`   | Yes                                  | User A's credentials                                                        |
| `E2E_UNPROVEN_USER_EMAIL` / `_PASSWORD` | Yes                                  | User B's credentials                                                        |

## Running

```bash
cd e2e
npm ci
npm run install-browsers

npm test                 # all projects
npm run test:idv         # IDV suite only
npm run test:headed      # watch the browser
npm run test:ui          # Playwright UI mode
npm run report           # open the last HTML report
npm run typecheck
```

Tests run serially (`workers: 1`) because they share test accounts whose IDV state is changed by the journeys. Give each journey its own user before enabling parallel runs.

## Sign-up feasibility probe

An opt-in probe navigates from the dev RP through IBM Verify's privacy, terms,
and name-entry screens to email entry using headless Chromium:

```bash
E2E_BASE_URL=https://app.dev.login-connexion.alpha.canada.ca npm run test:signup-probe
```

It uses a fresh browser context, needs no test-account credentials, and stops
before submitting an email address. It does not send verification emails, create
accounts, enroll MFA, or measure completed sign-ups. The config rejects non-dev
targets and disables traces, videos, screenshots, and retries. It runs separately
from the existing IDV suite and does not execute its authentication setup.

The page object is [`IbmVerifySignupPage`](./pages/IbmVerifySignupPage.ts), with
the probe in [`probes/signup-probe.spec.ts`](./probes/signup-probe.spec.ts).
Selectors use the current English Verify theme, not the frontend translations.
The terms checkbox uses keyboard selection because its GCDS label overlays the
native input; its checked state is asserted before continuing.

## End-to-end sign-up spike

The standalone core, [`runSignupSession(email)`](./spike/signup-session.ts), completes
one real staging registration and returns a `SignupResult`. By default it owns and closes
its browser, creates no recipient addresses, and has no dependency on the orchestrator,
Playwright test runner, shared test accounts, saved sessions, or E2E environment config:

1. Start at the RP, accept privacy/terms, and supply a test name.
2. Submit a unique `signup+spike-<uuid>@loadtest.dev.login-connexion.alpha.canada.ca` address.
3. Poll the private `gc-signin-dev-signup-otp` DynamoDB table for a fresh,
   unexpired OTP, then verify the email and create a random password.
4. Enroll a passkey using Chromium's CDP virtual authenticator, with resident
   credentials and simulated user verification/presence.
5. Skip the **optional** recovery method, confirm account completion, and accept
   the RP's information-sharing screen if presented. Staging can return directly
   to the authenticated profile without this screen.
6. Verify return to the staging dashboard and a successful authenticated profile API
   response with an active user, test name, non-empty user ID, and masked inbox address.

The normal suite's shared users and MFA exemptions are not used. Each run has a
fresh browser context and email address. AWS CLI credentials must already be
available in the shell, with `dynamodb:GetItem` access to the dev table in
`ca-central-1`; the applied signup-email unit provides a reader policy. The
existing test-account credential variables are not needed. OTP polling uses the
AWS SDK for JavaScript, so the standalone browser does not require AWS CLI at
runtime; credentials must be available through the SDK's normal provider chain.

[`session-cli.ts`](./spike/session-cli.ts) generates a fresh UUID-based address when
invoked without arguments, or uses an explicit address when supplied, then calls
the core. [`orchestrator.ts`](./spike/orchestrator.ts) invokes
the session CLI in **separate Node processes**, limited to the requested concurrency.
It does not generate or pass email addresses; it reads them from session results.
It replenishes free slots until the requested total is complete. Each session has
a 240-second process deadline and is not retried; failures do not stop other sessions.
This remains useful for local smoke tests; paced distributed execution uses ECS.

From this package directory, with AWS CLI, dependencies, and Chromium installed:

```bash
# One session with an automatically generated address
npm run signup:session

# One session using an address you supply (use a fresh address each time)
npm run signup:session -- signup+my-unique-label@loadtest.dev.login-connexion.alpha.canada.ca

# Orchestrate three fresh sign-ups in parallel
npm run test:signup-spike -- 3 3

# Five total sign-ups, at most two in flight
npm run test:signup-spike -- 5 2

# Focused tests without creating accounts
npm run test:signup-unit
```

The positional orchestrator arguments are total sign-ups and concurrency.
Both default to one; when only the total is supplied, concurrency equals that total.
Scripts compile TypeScript into the ignored `.signup-build/` directory. To get
machine-readable output without npm's build chatter, build once and run directly:

```bash
npm run build:signup
node .signup-build/spike/session-cli.js
node .signup-build/spike/session-cli.js signup+my-unique-label@loadtest.dev.login-connexion.alpha.canada.ca
node .signup-build/spike/orchestrator.js 3 3
```

A session writes one JSON result to stdout, with `email` (normalized to lowercase
to match the collector), `startedAt`, `completedAt`,
`durationMs`, and `status`. Success includes `userId`, `finalUrl`, and `passkeyCount`;
failure includes the failing `stage`, a sanitized `error` and an `errorType`.
Results also include stage durations and credential-free network diagnostics.
Failures may leave a
partially or fully created account. Raw Playwright/AWS exceptions are deliberately
not returned because they can contain credentials. Exit status is zero on success,
one on failure. The orchestrator emits one JSON summary with `requested`,
`concurrency`, `succeeded`, `failed`, `durationMs`, and individual `results`.
If a child crashes, times out, or returns malformed output, its report contains
an explicit process-level error instead of a session result; its email is unknown
and omitted. Any failed session
makes the orchestrator exit nonzero.

These commands create real accounts and send real email. Accounts are **not**
automatically deleted; passwords and virtual passkeys are kept only in memory
and are discarded afterward. Recipient addresses and successful elapsed times
are logged, but passwords, OTPs, session tokens, and passkey private material
are not. The standalone session produces no traces, videos, screenshots,
saved cookies, or test-runner failure contexts.

This is an English-theme feasibility spike targeting staging, not a paced load generator.
Three concurrent registrations do not demonstrate the eventual goal of ten
completed sign-ups per second. [target.ts](./spike/target.ts) fixes the RP to
`https://app.login-connexion.alpha.canada.ca`, with the staging API and Verify
origins; return URLs on dev or other RP origins are rejected. Email still uses
the unchanged dev collector's `signup` / `signup+label` inbox and dev AWS credentials.
The separate initial signup-page probe above remains dev-specific.

## Distributed ECS signup/sign-in worker

The optional signup-only manifest `timeoutPolicy: { maxTimeouts: 4, windowSeconds: 60 }`
enables the capacity probe without changing normal mixed-test or preparation behavior.
Terminal authentication failures with `TimeoutError`, `SessionDeadlineError`, or
`OtpTimeoutError` are durably saved before updating a shared, revision-guarded
DynamoDB timeout history. The fifth distinct session timeout in any rolling
`(t - 60s, t]` completion-time window stops the entire run. Duplicate reports do
not double-count; out-of-order events and windows crossing rate steps are included.
Non-timeout authentication failures continue; framework failures always stop.
Cancelled siblings are interruptions, not additional timeouts.
The threshold changes run state directly, without waiting for the minute controller;
other runners observe it before job starts and on their five-second heartbeat.
Already in-flight traffic may complete or be cancelled during propagation.
The controller's separate `ramp-shape.json` schedules 2 through 20 signup attempts/sec,
one minute per rate, with no credential preparation. No timeout budget is increased.

[`ecs-worker-cli.ts`](./spike/ecs-worker-cli.ts) is the standalone container entrypoint.
[`ecs-worker.ts`](./spike/ecs-worker.ts) runs a bounded session pool against an
independent S3 manifest. A task launches one Chromium process; every signup/sign-in
gets a fresh isolated context and virtual authenticator. The real cores accept an
optional borrowed browser, closing only their context. Local CLI/orchestrator behavior
is unchanged, with a 240-second deadline per context.

Preparation workers own whole **20-account credential batches**. Successful signup
exports credentials into memory, and only a complete batch is written once to Secrets
Manager. [`credential-batch.ts`](./spike/credential-batch.ts) validates exact account
membership, run/batch references and the 60 KiB maximum. There are no concurrent
secret updates, account leases, individual account secrets or credential files.

Measured workers fetch each required batch once before declaring readiness. The
controller releases a common start timestamp only after all workers are ready.
Sign-in uses the referenced account's email/password/passkey and verifies the same
profile user ID. Measured signup retains no credentials. Late measured jobs are
dropped rather than burst-replayed; duplicates are rejected by conditional job claims.
Every claimed job reports sanitized timing/status data, never account credentials.

Build the ARM64 image:

```bash
docker build --platform linux/arm64 --provenance=false \
  -f spike/Dockerfile -t canadalogin-browser-load:staging-20261202-arrivals .
```

The image defaults to the ECS CLI, not the Lambda runtime interface. Runtime AWS
credentials come from the task role. Configuration is `RUN_TABLE`, `RUN_BUCKET`,
`SECRET_PREFIX`, `RUN_ID`, `WORKER_ID`, and `WORK_MANIFEST_KEY`; none contains account
credentials. The manifest key must match `runs/<runId>/<workerId>.json`.
SIGTERM/cancellation closes Chromium; a hard watchdog bounds task runtime.
The distributed worker, control plane, result stores and credential batches run
in `ca-west-1`, with at most 32 measured sessions per task. The existing email/OTP
collector remains in `ca-central-1`; OTP reads intentionally cross regions.
Each task has a separate public egress IP shared by its browser contexts.

Both signup and sign-in send `X-LOAD-TESTING: true` to the staging frontend/API only,
not Verify or third-party origins. The shared session page factory uses CDP Fetch
interception rather than Playwright routing, preserving the browser's HTTP cache.
Header failures abort the session and are reported without raw request data.
The WAF still requires its configured source-IP allowlist; header-only exceptions
are separate operator changes and should be limited to the approved test window.

The small control Lambda, minute EventBridge tick, Fargate/IAM/networking, cost preflight,
private results and exact-name forced batch-secret cleanup are defined in the
Terraform repository's dev `browser_load` unit. Cleanup confirms task termination
before credential deletion and confirms deletion before finishing. See its README
for deployment and the safe example. The standalone dev unit was deployed in
ca-west-1 on November 30, 2026; existing application, WAF and email infrastructure
was left unchanged.

Workers persist live stage transitions and structured, credential-free events:
session stage/result, worker status, and five-second worker health. CPU/memory
sampling includes Chromium. Stage durations separate OTP waiting from submission;
diagnostics expose service/status/error categories, never raw URLs or payloads.
ECS signup/provision addresses are deterministic:
`signup+spike-<runId>-<jobId>@loadtest.dev.login-connexion.alpha.canada.ca`.
The private job record stores `signupEmail` before browser execution and in the
terminal result. Its `otp` metadata records request/wait/deadline times and, when
observed, the SES receipt time, message ID and worker observation time. No OTP
code is logged. Failed jobs can be joined directly to the collector's email-keyed
table or raw S3 mail, including mail received after the session timed out.
The OTP table expires codes after ten minutes; raw mail is retained for one day.
These correlation fields are excluded from the public dashboard.
The browser evidence recorder covers dynamic RP/Verify document, fetch and XHR
requests, including redirect hops, monotonic/wall-clock start times, response
headers/completion, available DNS/connect/TLS/send timings, and cancellation.
Known route words are retained; other path segments are redacted and the path
is hashed. Query strings, bodies, cookies and authorization headers are never
recorded. Only bounded `x-request-id`, `x-correlation-id`,
`x-global-transaction-id` and `traceparent` response values are eligible for
correlation; their availability is not guaranteed by IBM.
Named operations identify actions/navigation versus UI assertions and OTP waits.
Navigation clicks include Playwright's automatic navigation wait. The first
failure or pre-close checkpoint is persisted before session/run cancellation
and is not replaced by cleanup. Renderer readiness is probed with a bounded
CDP call; worker checkpoints include cgroup CPU/memory, available throttling/OOM
counters and Node event-loop delay. Missing counters are explicitly labelled.
Evidence is bounded to 96 dynamic request hops and 96 operations per session;
omitted counts and disconnection are retained. A request-start event alone does
not prove bytes were transmitted. Pending requests without a response may have
unavailable transport timings. Facts such as an observed Verify 503 or an
unfinished response body do not automatically establish the failure's cause:
attribution remains `inconclusive`, including when the client appears healthy.
Abrupt process/task termination may prevent a final checkpoint; missing evidence
must never be interpreted as a successful response or proof of IBM fault.
The control plane archives ECS exit categories and marks unfinished jobs interrupted
after task termination. Canonical control operations, retention, pricing and Logs
Insights query examples are in the Terraform `browser_load` README.
The standalone dev module also provides the
[live CloudWatch dashboard](https://ca-west-1.console.aws.amazon.com/cloudwatch/home?region=ca-west-1#dashboards:name=gc-signin-dev-browser-load).
Select a run ID and a time window covering preparation and measurement, then enable
one-minute auto-refresh. It shows worker-reported outcomes, minute-extrapolated hourly
signup/sign-in rates, latency, stages and email-submit-to-OTP-available waits.
The Runner health section graphs CPU, memory and active actions with one line per
runner, using metrics extracted from existing health logs. Queries and custom metrics
cost money; log/metric ingestion is delayed. Email wait includes the form transition
and polling/collector overhead, but excludes entering/submitting the OTP.
Use control `status` and the terminal S3 summary for authoritative lifecycle/final
totals, including interruptions and jobs that never started.

Preparation must succeed completely before measurement. During measurement,
isolated authentication failures are recorded without retrying or stopping the
schedule. Missed measured starts are capacity drops and continue the schedule,
without catch-up traffic or automatic scaling. Browser/task, credential and reporting failures instead
invalidate the run and stop every runner. The initiating failure is preserved;
sessions cancelled by it are `interrupted`, not independent authentication failures.

Terminal `loadOutcome` distinguishes `MET_TARGET` from `MISSED_TARGET`, separately
from test validity and attempted authentication success. RP/Verify request timing
samples measure browser TTFB, request-send to first-byte and total transfer time,
including networking rather than isolated server processing. They never include
URLs, headers or bodies; failed requests and omitted samples are counted explicitly.
Safe AWS calls use bounded SDK retries, not authentication retries or worker
replacement. Control `status` exposes `firstFailure`, `testValidity` and
`cleanupStatus` even during cleanup; terminal `authenticationOutcome` distinguishes
application failures in a valid test from an incomplete/invalid test.

The finished scratch benchmark/provisioning scripts have been removed. Their
1,027 synthetic pairs with zero failures supported pooling, not real CanadaLogin
throughput. Real dev and staging pilots have now succeeded, including email OTP,
passkey registration, cross-task credential preload and passkey sign-in. The staging
three-stage mini test completed eight measured signups and eight sign-ins without
failures, drops or interruptions. These small runs validate integration, not capacity.
Updating the target does not start a run.

## CI

Not enabled yet. The suite runs locally only for now.

A workflow scaffold is kept in [`ci/`](./ci) for a later task:

- [`ci/e2e-tests.yml`](./ci/e2e-tests.yml): runs on PRs that change `e2e/**`, after each dev deployment, nightly, and manually (dev or test). GitHub ignores it until it's moved to `.github/workflows/`.
- [`ci/setup-e2e-environments.sh`](./ci/setup-e2e-environments.sh): creates the dedicated `e2e-dev` / `e2e-test` GitHub environments and sets their variables, prompting for secrets. Requires repository admin access.

To enable it, have an admin run the setup script, then `git mv e2e/ci/e2e-tests.yml .github/workflows/e2e-tests.yml`.

This repository is public, so workflow artifacts can be downloaded by any GitHub user. The config already disables traces and videos in CI and never records the sign-in step.

## Troubleshooting

- **403 from the API:** the API's load balancer rejects non-browser user agents, including Playwright's default `HeadlessChrome`. Every project uses the `Desktop Chrome` device profile for this reason (see `playwright.config.ts`); keep it when adding projects.
- **`E2E_BASE_URL`** must be the frontend origin without a path (e.g. `https://app.dev.login-connexion.alpha.canada.ca`, not `.../en`).
- **User B tests fail because the Identity details card is shown:** User B's account has ID proofing data. Use an account that has never completed ID proofing.

## Writing tests

- Add a page object in `pages/` for each new screen; keep selectors there, not in specs.
- Prefer `getByRole` / `getByLabel`. GCDS components use shadow DOM; Playwright's role and CSS selectors pierce it.
- Cover both `en` and `fr` by looping over `LANGUAGES`.
- Wait for the API call a page depends on (see `gotoAndWaitForClaims` in `support/navigation.ts`) before asserting that something is absent.
- Never commit credentials or anything under `.auth/` (saved sessions contain live cookies).
- Never pass secrets to `fill()`, `type()` or `keyboard.insertText()`: their values appear in step titles and reports.
