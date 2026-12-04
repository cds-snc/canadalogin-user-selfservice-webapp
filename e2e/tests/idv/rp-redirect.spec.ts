import { expect, test } from "@playwright/test";

import { IbmVerifyLoginPage } from "../../pages/IbmVerifyLoginPage";
import { RpSimulatorDashboardPage } from "../../pages/RpSimulatorDashboardPage";
import { env } from "../../support/env";
import { TEST_USERS } from "../../support/testUsers";

type RelyingPartyInfoResponse = {
  data: {
    linkName: string;
    localized?: Record<string, { name: string; url: string }> | null;
  };
};

test("RP redirect uses the GC Profile URL and displays the RP name", async ({
  page,
}) => {
  const user = TEST_USERS.unproven;
  await page.goto(env.rpURL);
  await page.getByRole("link", { name: "log in", exact: true }).click();
  await new IbmVerifyLoginPage(page).login(user.email(), user.password());
  await page.waitForURL(new URL("/dashboard", env.rpURL).href, {
    timeout: 30_000,
  });

  const dashboard = new RpSimulatorDashboardPage(page);
  await dashboard.expectLoaded();

  const profileHref = await dashboard.gcProfileLink.getAttribute("href");
  if (!profileHref) {
    throw new Error("The RP simulator's GC Profile link is missing its URL");
  }
  const profileUrl = new URL(profileHref, env.rpURL);
  expect(profileUrl.origin).toBe(new URL(env.baseURL).origin);
  const rpClientId = profileUrl.searchParams.get("rp_client_id");
  if (!rpClientId) {
    throw new Error("The RP simulator's GC Profile URL is missing rp_client_id");
  }

  const rpInfoResponsePromise = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith("/v1/users/rp_info") &&
      response.request().method() === "GET",
  );
  await dashboard.openGcProfile();
  await page.waitForURL(
    (url) =>
      url.origin === new URL(env.baseURL).origin &&
      url.pathname === "/en",
    { timeout: 30_000 },
  );

  const rpInfoResponse = await rpInfoResponsePromise;
  expect(rpInfoResponse.status()).toBe(200);
  const rpInfoBody = (await rpInfoResponse.json()) as RelyingPartyInfoResponse;
  const rpName = rpInfoBody.data.localized?.en?.name ?? rpInfoBody.data.linkName;
  if (!rpName) {
    throw new Error("The RP info response does not include a relying-party name");
  }

  await expect(
    page.getByRole("link", { name: rpName, exact: true }),
  ).toBeVisible();
});
