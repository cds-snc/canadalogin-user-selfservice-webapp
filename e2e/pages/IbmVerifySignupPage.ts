import { expect, type Page } from "@playwright/test";
import type { OperationRunner } from "../spike/browser-evidence";

export class IbmVerifySignupPage {
  constructor(private readonly page: Page) {}

  async navigateToEmailEntry(
    firstName: string, lastName: string,
    onStage?: (stage: "rp-navigation" | "privacy" | "terms" | "names") => Promise<void>,
    onOperation?: OperationRunner,
  ) {
    const run: OperationRunner = onOperation ?? (async (_name, _kind, _timeout, action) => action());
    await onStage?.("rp-navigation");
    await run("rp.open", "navigation", 30_000, () => this.page.goto("/en"));
    await run("rp.create-account", "navigation", 20_000, () => this.page
      .getByRole("button", { name: "Create a CanadaLogin", exact: true })
      .click());
    await run("privacy.wait-for-heading", "assertion", 30_000, () => expect(
      this.page.getByRole("heading", { name: "Privacy", exact: true }),
    ).toBeVisible({ timeout: 30_000 }));
    await onStage?.("privacy");
    await run("privacy.continue", "navigation", 20_000, () => this.continue());
    await run("terms.wait-for-heading", "assertion", 5_000, () => expect(
      this.page.getByRole("heading", { name: /Terms and Conditions Summary/ }),
    ).toBeVisible());
    await onStage?.("terms");

    const terms = this.page.getByRole("checkbox", {
      name: "I have read and agree to the full terms and conditions.",
      exact: true,
    });
    // The GCDS label overlays the checkbox and intercepts pointer clicks.
    await run("terms.select", "action", 20_000, () => terms.press("Space"));
    await run("terms.assert-selected", "assertion", 5_000, () => expect(terms).toBeChecked());
    await run("terms.continue", "navigation", 20_000, () => this.continue());

    await onStage?.("names");
    await run("names.first", "action", 20_000, () => this.page
      .getByRole("textbox", { name: "First name", exact: true })
      .fill(firstName));
    await run("names.last", "action", 20_000, () => this.page
      .getByRole("textbox", { name: "Last name", exact: true })
      .fill(lastName));
    await run("names.continue", "navigation", 20_000, () => this.continue());
    await run("email.wait-for-heading", "assertion", 5_000, () => expect(
      this.page.getByRole("heading", { name: /Enter your email/ }),
    ).toBeVisible());
    await run("email.wait-for-address", "assertion", 5_000, () => expect(
      this.page.getByRole("textbox", { name: "Email address", exact: true }),
    ).toBeVisible());
  }

  private async continue() {
    await this.page
      .getByRole("button", { name: "Continue", exact: true })
      .click();
  }
}
