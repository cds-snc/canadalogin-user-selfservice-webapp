import { BrowserRouter } from "react-router";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
} from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import EditContactPhoneNumberPage from "../components/EditContactPhoneNumberPage";
import { UserProvider } from "../../../components/Providers/UserProvider";
import { LanguageProvider } from "../../../components/Providers/LanguageProvider";
import i18n from "../../../i18n/test";
import "@testing-library/jest-dom/vitest";

// Declare mock functions first
const mockNavigate = vi.fn();
const mockLocation = { state: null };
let mockParams = { language: "en", step: undefined };
const mockStepContent = vi.fn(({ StepComponent }) => StepComponent);

// Mock react-router hooks
vi.mock("react-router", async () => {
  const actual = await vi.importActual("react-router");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useLocation: () => mockLocation,
    useParams: () => mockParams,
  };
});

// Mock auth service
vi.mock("../../../services/authService", () => ({
  authService: {
    transientOtpSend: vi.fn(),
    transientOtpVerify: vi.fn(),
    update_my_user_profile: vi.fn(),
    update_phone_with_otp: vi.fn(),
    verify_phone_otp_for_update: vi.fn(),
    get_my_user_profile: vi.fn(),
    logout: vi.fn(),
    get_relying_party_info: vi.fn(),
  },
}));

// Mock utility functions
vi.mock("../../../utils/functions", () => ({
  getPageContent: () => ({
    11: "Loading...",
    error: "An error occurred",
  }),
}));

vi.mock("../../../utils/routeHelpers", () => ({
  path: vi.fn(() => "/en/profile"),
}));

vi.mock("../../../utils/userProfileDispatch", () => ({
  userProfileDispatch: () => ({
    updateProfileSuccess: vi.fn(),
  }),
}));

// Mock constants
vi.mock("../../../utils/constants", async () => {
  const actual = await vi.importActual("../../../utils/constants");
  return {
    ...actual,
    SERVICES: [{ id: 1, title: "Test Service", description: "", url: "#" }],
  };
});

// Mock components
vi.mock("../components/EnterPhoneNumber", () => ({
  default: ({
    onNext,
    onCancel,
    errorMessage,
    phoneFormData,
    onChangePhoneForm,
  }) => (
    <div data-testid="enter-phone-number">
      <gcds-heading tag="h1" tabIndex={-1}>
        Enter phone
      </gcds-heading>
      <h2>Enter Phone Number</h2>
      {errorMessage && <div data-testid="error">{errorMessage}</div>}
      <input
        data-testid="phone-input"
        value={phoneFormData?.phoneNumber || ""}
        onChange={(e) => onChangePhoneForm?.("phoneNumber", e.target.value)}
      />
      <button data-testid="next-btn" onClick={onNext}>
        Next
      </button>
      <button data-testid="cancel-btn" onClick={onCancel}>
        Cancel
      </button>
    </div>
  ),
}));

vi.mock("../components/OtpVerification", () => ({
  default: ({
    onNext,
    onCancel,
    onBack,
    requestNewOtpCode,
    phoneFormData,
    onChangePhoneForm,
    errorMessage,
  }) => (
    <div data-testid="otp-verification">
      <gcds-heading tag="h1" tabIndex={-1}>
        Verify phone
      </gcds-heading>
      <h2>OTP Verification</h2>
      {errorMessage && <div data-testid="otp-error">{errorMessage}</div>}
      <input
        data-testid="otp-input"
        value={phoneFormData?.otp || ""}
        onChange={(e) => onChangePhoneForm?.("otp", e.target.value)}
      />
      <button data-testid="verify-btn" onClick={onNext}>
        Verify
      </button>
      <button data-testid="back-btn" onClick={onBack}>
        Back
      </button>
      <button data-testid="cancel-btn" onClick={onCancel}>
        Cancel
      </button>
      <button
        data-testid="resend-btn"
        onClick={() => requestNewOtpCode(phoneFormData?.otpType)}
      >
        Resend
      </button>
    </div>
  ),
}));

vi.mock("../components/ConfirmUpdate", () => ({
  default: ({ onNext, onCancel, phoneFormData }) => (
    <div data-testid="confirm-update">
      <gcds-heading tag="h1" tabIndex={-1}>
        Confirm Update
      </gcds-heading>
      <p>Phone: {phoneFormData?.phoneNumber}</p>
      <button data-testid="confirm-btn" onClick={onNext}>
        Confirm
      </button>
      <button data-testid="cancel-btn" onClick={onCancel}>
        Cancel
      </button>
    </div>
  ),
}));

vi.mock("../components/SuccessfullyUpdated", () => ({
  default: ({ onNext, onCancel, phoneFormData }) => (
    <div data-testid="successfully-updated">
      <gcds-heading tag="h1" tabIndex={-1}>
        Successfully Updated
      </gcds-heading>
      <p>New phone: {phoneFormData?.phoneNumber}</p>
      <button data-testid="back-to-profile-btn" onClick={onNext}>
        Back to profile
      </button>
      <button data-testid="sign-out-btn" onClick={onCancel}>
        Sign out
      </button>
    </div>
  ),
}));

vi.mock("../../../components/Wizard/StepContent", () => ({
  default: (props) => mockStepContent(props),
}));

vi.mock("../../../components/Layout/Loading", () => ({
  default: ({ text }) => <div data-testid="loader">{text}</div>,
}));

const mockUserState = {
  isLoading: false,
  loadingText: null,
  userData: {
    service: "Test Service",
    language: "en",
    email: "test@example.com",
    id: "test-user-123",
  },
  userProfile: {
    id: "test-user-123",
    userName: "testuser",
    name: {
      givenName: "John",
      familyName: "Doe",
      formatted: "John Doe",
    },
  },
};

const TestWrapper = ({ children }) => (
  <BrowserRouter>
    <UserProvider initial={mockUserState}>
      <LanguageProvider>{children}</LanguageProvider>
    </UserProvider>
  </BrowserRouter>
);

describe("EditContactPhoneNumberPage Component", () => {
  let mockAuthService;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockLocation.state = null;

    // Reset mockParams to default
    mockParams = { language: "en", step: undefined };
    await i18n.changeLanguage("en");

    // Get the mocked auth service
    const { authService } = await import("../../../services/authService");
    mockAuthService = authService;
  });

  it("renders enter phone step by default", async () => {
    await act(async () => {
      render(
        <TestWrapper>
          <EditContactPhoneNumberPage />
        </TestWrapper>,
      );
    });

    expect(screen.getByTestId("enter-phone-number")).toBeInTheDocument();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    await waitFor(() =>
      expect(
        screen.getByText("Enter phone").closest("gcds-heading"),
      ).toHaveFocus(),
    );
    expect(screen.getByText("Enter Phone Number")).toBeInTheDocument();
  });

  it("focuses the OTP heading after continuing", async () => {
    mockAuthService.transientOtpSend.mockResolvedValue({
      data: { trxnId: "test-trxn-id" },
    });

    render(
      <TestWrapper>
        <EditContactPhoneNumberPage />
      </TestWrapper>,
    );

    await act(async () => {
      fireEvent.click(screen.getByTestId("next-btn"));
    });

    await waitFor(() => {
      expect(screen.getByTestId("otp-verification")).toBeInTheDocument();
    });
    await waitFor(() =>
      expect(
        screen.getByText("Verify phone").closest("gcds-heading"),
      ).toHaveFocus(),
    );
    expect(screen.getAllByRole("main")).toHaveLength(1);
  });

  it("focuses the confirmation and success headings after the next frame", async () => {
    mockAuthService.transientOtpSend.mockResolvedValue({
      data: { trxnId: "test-trxn-id" },
    });
    mockAuthService.verify_phone_otp_for_update.mockResolvedValue({
      success: true,
      data: { verificationProofId: "test-proof-id" },
    });
    mockAuthService.update_phone_with_otp.mockResolvedValue({
      success: true,
      data: { phoneNumbers: [{ value: "+15551234567" }] },
    });

    let queuedFrame;
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback) => {
        queuedFrame = callback;
        return 1;
      }),
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());

    const flushFocusFrame = async () => {
      const callback = queuedFrame;
      queuedFrame = undefined;
      expect(callback).toBeTypeOf("function");
      await act(async () => callback(0));
    };

    try {
      render(
        <TestWrapper>
          <EditContactPhoneNumberPage />
        </TestWrapper>,
      );
      await flushFocusFrame();

      fireEvent.change(screen.getByTestId("phone-input"), {
        target: { value: "+15551234567" },
      });
      await act(async () => {
        fireEvent.click(screen.getByTestId("next-btn"));
      });
      await waitFor(() =>
        expect(screen.getByTestId("otp-verification")).toBeInTheDocument(),
      );
      await flushFocusFrame();

      fireEvent.change(screen.getByTestId("otp-input"), {
        target: { value: "123456" },
      });
      await act(async () => {
        fireEvent.click(screen.getByTestId("verify-btn"));
      });
      await waitFor(() =>
        expect(screen.getByTestId("confirm-update")).toBeInTheDocument(),
      );
      await flushFocusFrame();
      expect(
        screen.getByText("Confirm Update").closest("gcds-heading"),
      ).toHaveFocus();

      await act(async () => {
        fireEvent.click(screen.getByTestId("confirm-btn"));
      });
      await waitFor(() =>
        expect(screen.getByTestId("successfully-updated")).toBeInTheDocument(),
      );
      await flushFocusFrame();
      expect(
        screen.getByText("Successfully Updated").closest("gcds-heading"),
      ).toHaveFocus();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("handles phone number input changes", async () => {
    await act(async () => {
      render(
        <TestWrapper>
          <EditContactPhoneNumberPage />
        </TestWrapper>,
      );
    });

    const phoneInput = screen.getByTestId("phone-input");
    fireEvent.change(phoneInput, { target: { value: "+15551234567" } });

    expect(phoneInput).toHaveValue("+15551234567");
  });

  it("shows OTP verification after successful OTP send", async () => {
    mockAuthService.transientOtpSend.mockResolvedValue({
      data: { trxnId: "test-trxn-id" },
    });

    render(
      <TestWrapper>
        <EditContactPhoneNumberPage />
      </TestWrapper>,
    );

    // Enter phone number
    const phoneInput = screen.getByTestId("phone-input");
    fireEvent.change(phoneInput, { target: { value: "+15551234567" } });

    // Click next to send OTP
    const nextBtn = screen.getByTestId("next-btn");
    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(mockAuthService.transientOtpSend).toHaveBeenCalledWith({
        destination: "+15551234567",
        user_id: "test-user-123",
        otpType: "sms",
        countAsContactPhoneUpdate: true,
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId("otp-verification")).toBeInTheDocument();
    });
  });

  it("handles OTP send errors", async () => {
    mockAuthService.transientOtpSend.mockRejectedValue({
      data: { message: "Invalid phone number" },
    });

    render(
      <TestWrapper>
        <EditContactPhoneNumberPage />
      </TestWrapper>,
    );

    const phoneInput = screen.getByTestId("phone-input");
    fireEvent.change(phoneInput, { target: { value: "invalid" } });

    const nextBtn = screen.getByTestId("next-btn");
    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(screen.getByTestId("error")).toHaveTextContent(
        "Invalid phone number",
      );
    });
    expect(mockStepContent.mock.calls.at(-1)?.[0]?.errorLinks).toEqual({
      "#cp-phone-number": expect.any(String),
    });
  });

  it("renders exact English otp_send_rate_limit message in OTP send flow", async () => {
    mockAuthService.transientOtpSend.mockRejectedValue({
      data: { message: "otp_send_rate_limit" },
    });

    render(
      <TestWrapper>
        <EditContactPhoneNumberPage />
      </TestWrapper>,
    );

    fireEvent.change(screen.getByTestId("phone-input"), {
      target: { value: "+15551234567" },
    });
    fireEvent.click(screen.getByTestId("next-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("error")).toHaveTextContent(
        "You have reached the maximum number of verification code requests. Wait 5 minutes and try again.",
      );
    });
  });

  it("renders exact French otp_send_rate_limit message in OTP send flow", async () => {
    mockParams = { language: "fr", step: undefined };
    await i18n.changeLanguage("fr");
    mockAuthService.transientOtpSend.mockRejectedValue({
      data: { message: "otp_send_rate_limit" },
    });

    render(
      <TestWrapper>
        <EditContactPhoneNumberPage />
      </TestWrapper>,
    );

    fireEvent.change(screen.getByTestId("phone-input"), {
      target: { value: "+15551234567" },
    });
    fireEvent.click(screen.getByTestId("next-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("error")).toHaveTextContent(
        "Vous avez atteint la limite de demandes de code de vérification. Veuillez attendre 5 minutes et réessayer.",
      );
    });
  });

  it("shows confirm step after OTP verification", async () => {
    mockAuthService.transientOtpSend.mockResolvedValue({
      data: { trxnId: "test-trxn-id" },
    });
    mockAuthService.verify_phone_otp_for_update.mockResolvedValue({
      success: true,
      data: { verificationProofId: "test-proof-id" },
    });

    render(
      <TestWrapper>
        <EditContactPhoneNumberPage />
      </TestWrapper>,
    );

    // Enter phone number and send OTP
    const phoneInput = screen.getByTestId("phone-input");
    fireEvent.change(phoneInput, { target: { value: "+15551234567" } });
    const nextBtn = screen.getByTestId("next-btn");
    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(screen.getByTestId("otp-verification")).toBeInTheDocument();
    });

    // Enter OTP
    const otpInput = screen.getByTestId("otp-input");
    fireEvent.change(otpInput, { target: { value: "123456" } });

    // Click verify - validates OTP then moves to confirm step
    const verifyBtn = screen.getByTestId("verify-btn");
    fireEvent.click(verifyBtn);

    await waitFor(() => {
      expect(mockAuthService.verify_phone_otp_for_update).toHaveBeenCalledWith(
        "123456",
        "test-trxn-id",
        "sms",
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId("confirm-update")).toBeInTheDocument();
    });
  });

  it("completes profile update and shows success", async () => {
    mockAuthService.transientOtpSend.mockResolvedValue({
      data: { trxnId: "test-trxn-id" },
    });

    mockAuthService.verify_phone_otp_for_update.mockResolvedValue({
      success: true,
      data: { verificationProofId: "test-proof-id" },
    });

    mockAuthService.update_phone_with_otp.mockResolvedValue({
      success: true,
      data: { phoneNumbers: [{ value: "+15551234567" }] },
    });
    mockAuthService.logout.mockResolvedValue({
      data: { redirect_url: "https://example.com/logout" },
    });

    render(
      <TestWrapper>
        <EditContactPhoneNumberPage />
      </TestWrapper>,
    );

    // Step 1: Enter phone
    const phoneInput = screen.getByTestId("phone-input");
    fireEvent.change(phoneInput, { target: { value: "+15551234567" } });
    fireEvent.click(screen.getByTestId("next-btn"));

    // Step 2: Verify OTP
    await waitFor(() => {
      expect(screen.getByTestId("otp-verification")).toBeInTheDocument();
    });
    const otpInput = screen.getByTestId("otp-input");
    fireEvent.change(otpInput, { target: { value: "123456" } });
    fireEvent.click(screen.getByTestId("verify-btn"));

    // Step 3: Confirm update
    await waitFor(() => {
      expect(screen.getByTestId("confirm-update")).toBeInTheDocument();
    });
    const confirmBtn = screen.getByTestId("confirm-btn");
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockAuthService.update_phone_with_otp).toHaveBeenCalledWith(
        "test-proof-id",
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId("successfully-updated")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("back-to-profile-btn"));

    expect(mockNavigate).toHaveBeenCalledWith("/en/profile", {
      state: { focusPageHeading: true },
    });
    expect(mockAuthService.logout).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("sign-out-btn"));

    await waitFor(() => {
      expect(mockAuthService.logout).toHaveBeenCalledTimes(1);
    });
  });

  it("shows rate-limit error when phone verification change limit is reached", async () => {
    mockAuthService.transientOtpSend.mockResolvedValue({
      data: { trxnId: "test-trxn-id" },
    });
    mockAuthService.verify_phone_otp_for_update.mockResolvedValue({
      success: true,
      data: { verificationProofId: "test-proof-id" },
    });
    mockAuthService.update_phone_with_otp.mockRejectedValue({
      data: { message: "phone_mfa_change_rate_limit" },
    });

    render(
      <TestWrapper>
        <EditContactPhoneNumberPage />
      </TestWrapper>,
    );

    fireEvent.change(screen.getByTestId("phone-input"), {
      target: { value: "+15551234567" },
    });
    fireEvent.click(screen.getByTestId("next-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("otp-verification")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId("otp-input"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByTestId("verify-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("confirm-update")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("confirm-btn"));

    await waitFor(() => {
      const lastStepContentCall = mockStepContent.mock.calls.at(-1)?.[0];
      expect(lastStepContentCall?.errorCode).toBe(
        "phone_mfa_change_rate_limit",
      );
      expect(lastStepContentCall?.errorLinks).toEqual({
        "#cp-phone-number": expect.any(String),
      });
    });
    expect(screen.getByTestId("enter-phone-number")).toBeInTheDocument();
  });

  it("handles back navigation from OTP verification", async () => {
    mockAuthService.transientOtpSend.mockResolvedValue({
      data: { trxnId: "test-trxn-id" },
    });

    render(
      <TestWrapper>
        <EditContactPhoneNumberPage />
      </TestWrapper>,
    );

    // Navigate to OTP step
    const phoneInput = screen.getByTestId("phone-input");
    fireEvent.change(phoneInput, { target: { value: "+15551234567" } });
    fireEvent.click(screen.getByTestId("next-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("otp-verification")).toBeInTheDocument();
    });

    const backBtn = screen.getByTestId("back-btn");
    fireEvent.click(backBtn);

    await waitFor(() => {
      expect(screen.getByTestId("enter-phone-number")).toBeInTheDocument();
    });

    expect(mockNavigate).toHaveBeenCalledWith(
      "/en/profile/update-contact-phone",
      { replace: true },
    );
  });

  it("handles cancel navigation", async () => {
    await act(async () => {
      render(
        <TestWrapper>
          <EditContactPhoneNumberPage />
        </TestWrapper>,
      );
    });

    const cancelBtn = screen.getByTestId("cancel-btn");
    fireEvent.click(cancelBtn);

    expect(mockNavigate).toHaveBeenCalledWith("/en/profile", {
      state: { focusPageHeading: true },
    });
  });

  it("handles resend OTP functionality", async () => {
    mockAuthService.transientOtpSend.mockResolvedValue({
      data: { trxnId: "test-trxn-id" },
    });

    render(
      <TestWrapper>
        <EditContactPhoneNumberPage />
      </TestWrapper>,
    );

    // Navigate to OTP step
    const phoneInput = screen.getByTestId("phone-input");
    fireEvent.change(phoneInput, { target: { value: "+15551234567" } });
    fireEvent.click(screen.getByTestId("next-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("otp-verification")).toBeInTheDocument();
    });

    // Clear previous calls
    mockAuthService.transientOtpSend.mockClear();

    // Resend OTP
    const resendBtn = screen.getByTestId("resend-btn");
    fireEvent.click(resendBtn);

    await waitFor(() => {
      expect(mockAuthService.transientOtpSend).toHaveBeenCalledWith({
        destination: "+15551234567",
        user_id: "test-user-123",
        otpType: "sms",
      });
    });
  });

  it("returns to enter phone with phone input error link when resend hits phone change rate limit", async () => {
    mockAuthService.transientOtpSend
      .mockResolvedValueOnce({
        data: { trxnId: "test-trxn-id" },
      })
      .mockRejectedValueOnce({
        data: { message: "phone_mfa_change_rate_limit" },
      });

    render(
      <TestWrapper>
        <EditContactPhoneNumberPage />
      </TestWrapper>,
    );

    fireEvent.change(screen.getByTestId("phone-input"), {
      target: { value: "+15551234567" },
    });
    fireEvent.click(screen.getByTestId("next-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("otp-verification")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("resend-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("enter-phone-number")).toBeInTheDocument();
    });

    expect(mockNavigate).toHaveBeenCalledWith(
      "/en/profile/update-contact-phone",
      { replace: true },
    );

    const lastStepContentCall = mockStepContent.mock.calls.at(-1)?.[0];
    expect(lastStepContentCall?.errorCode).toBe("phone_mfa_change_rate_limit");
    expect(lastStepContentCall?.errorLinks?.["#cp-phone-number"]).toBe(
      lastStepContentCall?.errorMessage,
    );
  });

  it("shows loading state when localLoading is true", async () => {
    // Use a manually-resolved promise so we can drain all async work before
    // the test exits. Without this the pending timer fires after jsdom tears
    // down, causing "window is not defined" unhandled errors.
    let resolveOtp;
    mockAuthService.transientOtpSend.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveOtp = resolve;
        }),
    );

    render(
      <TestWrapper>
        <EditContactPhoneNumberPage />
      </TestWrapper>,
    );

    const nextBtn = screen.getByTestId("next-btn");
    fireEvent.click(nextBtn);

    expect(screen.getByTestId("loader")).toBeInTheDocument();
    expect(screen.getByText("Loading...")).toBeInTheDocument();

    // Resolve the promise and flush all resulting React state updates so no
    // async work is left pending when the test environment is torn down.
    await act(async () => {
      resolveOtp({ data: { trxnId: "test" } });
    });
  });

  it("shows remaining attempts message on OTP verification failure", async () => {
    mockAuthService.transientOtpSend.mockResolvedValue({
      data: { trxnId: "test-trxn-id" },
    });
    mockAuthService.verify_phone_otp_for_update.mockRejectedValue({
      data: {
        message: "invalidCode",
        retries: 4,
        attempts: 1,
        trxnId: "new-trxn-id",
      },
    });

    render(
      <TestWrapper>
        <EditContactPhoneNumberPage />
      </TestWrapper>,
    );

    const phoneInput = screen.getByTestId("phone-input");
    fireEvent.change(phoneInput, { target: { value: "+15551234567" } });
    fireEvent.click(screen.getByTestId("next-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("otp-verification")).toBeInTheDocument();
    });

    const otpInput = screen.getByTestId("otp-input");
    fireEvent.change(otpInput, { target: { value: "999999" } });
    fireEvent.click(screen.getByTestId("verify-btn"));

    await waitFor(() => {
      expect(mockAuthService.verify_phone_otp_for_update).toHaveBeenCalled();
    });

    await waitFor(() => {
      const otpError = screen.getByTestId("otp-error");
      expect(otpError.textContent).toContain("3");
    });
  });

  it("clears stale OTP errors when the flow reaches success", async () => {
    mockAuthService.transientOtpSend.mockResolvedValue({
      data: { trxnId: "test-trxn-id" },
    });
    mockAuthService.verify_phone_otp_for_update
      .mockRejectedValueOnce({
        data: {
          message: "invalidCode",
          retries: 4,
          attempts: 1,
          trxnId: "new-trxn-id",
        },
      })
      .mockResolvedValueOnce({
        success: true,
        data: { verificationProofId: "test-proof-id" },
      });
    mockAuthService.update_phone_with_otp.mockResolvedValue({
      success: true,
      data: { phoneNumbers: [{ value: "+15551234567" }] },
    });

    render(
      <TestWrapper>
        <EditContactPhoneNumberPage />
      </TestWrapper>,
    );

    fireEvent.change(screen.getByTestId("phone-input"), {
      target: { value: "+15551234567" },
    });
    fireEvent.click(screen.getByTestId("next-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("otp-verification")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId("otp-input"), {
      target: { value: "111111" },
    });
    fireEvent.click(screen.getByTestId("verify-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("otp-error")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId("otp-input"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByTestId("verify-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("confirm-update")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("confirm-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("successfully-updated")).toBeInTheDocument();
    });

    const lastStepContentCall = mockStepContent.mock.calls.at(-1)?.[0];
    expect(lastStepContentCall?.errorCode).toBe("");
    expect(lastStepContentCall?.errorMessage).toBe("");
  });
});
