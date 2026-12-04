import { expect, type Locator, type Page } from "@playwright/test";

/** RP simulator dashboard after signing in. */
export class RpSimulatorDashboardPage {
  readonly gcProfileLink: Locator;

  constructor(private readonly page: Page) {
    this.gcProfileLink = page.getByRole("link", {
      name: "GC Profile",
      exact: true,
    });
  }

  async expectLoaded() {
    await expect(this.gcProfileLink).toBeVisible();
  }

  async openGcProfile() {
    await this.gcProfileLink.click();
  }
}
