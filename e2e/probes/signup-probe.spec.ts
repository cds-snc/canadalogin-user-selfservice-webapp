import { expect, test } from "@playwright/test";
import { IbmVerifySignupPage } from "../pages/IbmVerifySignupPage";

test("navigate from the RP to email entry without sending email", async ({
  page,
}) => {
  await new IbmVerifySignupPage(page).navigateToEmailEntry("Load", "Test");
  await expect(page).toHaveURL(
    /^https:\/\/auth\.dev\.login-connexion\.alpha\.canada\.ca\/flows\//,
  );
  await expect(
    page.getByRole("textbox", { name: "Email address", exact: true }),
  ).toBeEmpty();
  await expect(
    page.getByRole("radio", { name: "English", exact: true }),
  ).toBeChecked();
});
