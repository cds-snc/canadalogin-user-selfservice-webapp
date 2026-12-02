import ReactGA from "react-ga4";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { trackAnalyticsEvent } from "../gatag";

vi.mock("react-ga4", () => ({
  default: {
    event: vi.fn(),
  },
}));

describe("utils/gatag", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    {
      form_id: "mfa_phone_number",
      step: "enroll_mfa",
      message: "OTP verification is required to delete a validated MFA factor",
      error_id: "validated_mfa_delete_requires_otp",
    },
    {
      form_id: "email_address_update",
      step: "email_otp_validation",
      message: "The provided data is not valid.",
      error_id: "email_email_otp_invalid_data",
    },
    {
      form_id: "contact_phone_number_update",
      step: "enter_phone_number",
      message: "The provided data is not valid.",
      error_id: "phone_enter_phone_invalid_data",
    },
    {
      form_id: "contact_phone_number_update",
      step: "confirm_update",
      message: "The provided data is not valid.",
      error_id: "phone_confirm_invalid_data",
    },
    {
      form_id: "mfa_phone_number",
      step: "enroll_mfa",
      message: "The provided data is not valid.",
      error_id: "mfa_enroll_invalid_data",
    },
    {
      form_id: "email_address_update",
      step: "confirm_update",
      message: "Upstream service returned the following HTTP status code: 403.",
      error_id: "upstream_http_403",
    },
    {
      form_id: "email_address_update",
      step: "confirm_update",
      message: "Upstream service returned the following HTTP status code: 409.",
      error_id: "upstream_http_409",
    },
    {
      form_id: "mfa_phone_number",
      step: "mfa_otp",
      message: "Upstream service returned the following HTTP status code: 503.",
      error_id: "upstream_http_503",
    },
    {
      form_id: "mfa_phone_number",
      step: "add_mfa_verify_password",
      message: "Upstream request timed out.",
      error_id: "upstream_request_timed_out",
    },
    {
      form_id: "contact_phone_number_update",
      step: "enter_phone_number",
      message: "Authentication failed. Please try again.",
      error_id: "authentication_failed",
    },
    {
      form_id: "add_passkey",
      step: "add_passkey",
      message: "Network Error",
      error_id: "network_error",
    },
  ])(
    "maps the $message error to a stable code",
    ({ form_id, step, message, error_id }) => {
      trackAnalyticsEvent({
        event: "form_step_end",
        form_id,
        step,
        error: message,
      });

      expect(ReactGA.event).toHaveBeenCalledWith(
        "form_step_end",
        expect.objectContaining({ error_id }),
      );
      expect(error_id).not.toContain(" ");
      expect(error_id).not.toBe(message);
      expect(error_id.length).toBeLessThan(40);
    },
  );

  it("preserves machine-readable codes and replaces unknown sentences", () => {
    trackAnalyticsEvent({
      event: "form_step_end",
      form_id: "delete_mfa_phone_number",
      step: "delete_mfa_verify_password",
      error: "CSIAM0011E",
    });

    expect(ReactGA.event).toHaveBeenLastCalledWith(
      "form_step_end",
      expect.objectContaining({ error_id: "CSIAM0011E" }),
    );

    trackAnalyticsEvent({
      event: "form_step_end",
      form_id: "delete_mfa_phone_number",
      step: "confirm_delete",
      error: "An unexpected sentence from the server.",
    });

    expect(ReactGA.event).toHaveBeenLastCalledWith(
      "form_step_end",
      expect.objectContaining({
        error_id: expect.any(String),
      }),
    );

    const calls = vi.mocked(ReactGA.event).mock.calls;
    const sentParams = calls[calls.length - 1]?.[1] as {
      error_id: string;
    };
    expect(sentParams.error_id.length).toBeLessThan(40);
  });

  it("keeps oversized machine codes under 40 characters", () => {
    const longMachineCode = "long_machine_code_".repeat(4);
    trackAnalyticsEvent({
      event: "form_step_end",
      form_id: "delete_mfa_phone_number",
      step: "delete_mfa_verify_password",
      error: longMachineCode,
    });

    const calls = vi.mocked(ReactGA.event).mock.calls;
    const sentParams = calls[calls.length - 1]?.[1] as {
      error_id: string;
    };
    expect(sentParams.error_id.length).toBeLessThan(40);
    expect(sentParams.error_id).not.toBe(longMachineCode);
  });
});
