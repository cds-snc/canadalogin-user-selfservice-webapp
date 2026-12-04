import { describe, it, expect } from "vitest";
import { getIdDetailsHeadingKey } from "../identityDocuments";

describe("getIdDetailsHeadingKey", () => {
  it("returns passportHeading for PASSPORT", () => {
    expect(getIdDetailsHeadingKey("PASSPORT")).toBe(
      "InPersonDetailsConfig.headings.passport",
    );
  });

  it("returns driverLicenceHeading for DRIVERS_LICENCE", () => {
    expect(getIdDetailsHeadingKey("DRIVERS_LICENCE")).toBe(
      "InPersonDetailsConfig.headings.driverLicence",
    );
  });

  it("returns photoIdHeading for PROVINCIAL_PHOTO_ID", () => {
    expect(getIdDetailsHeadingKey("PROVINCIAL_PHOTO_ID")).toBe(
      "InPersonDetailsConfig.headings.photoId",
    );
  });

  it("returns healthCardHeading for PROVINCIAL_HEALTH_CARD", () => {
    expect(getIdDetailsHeadingKey("PROVINCIAL_HEALTH_CARD")).toBe(
      "InPersonDetailsConfig.headings.healthCard",
    );
  });

  it("returns permanentResidentHeading for PERMANENT_RESIDENT_CARD", () => {
    expect(getIdDetailsHeadingKey("PERMANENT_RESIDENT_CARD")).toBe(
      "InPersonDetailsConfig.headings.permanentResident",
    );
  });

  it("returns indianStatusHeading for INDIAN_STATUS_CARD", () => {
    expect(getIdDetailsHeadingKey("INDIAN_STATUS_CARD")).toBe(
      "InPersonDetailsConfig.headings.indianStatus",
    );
  });

  it("returns comboCardHeading for COMBO_CARD", () => {
    expect(getIdDetailsHeadingKey("COMBO_CARD")).toBe(
      "InPersonDetailsConfig.headings.comboCard",
    );
  });
});
