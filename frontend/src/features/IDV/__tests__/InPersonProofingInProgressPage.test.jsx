import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import InPersonProofingInProgress from "../InPerson/shared/InPersonProofingInProgress";

const mockResendInPersonVerificationEmail = vi.fn();
const mockGetClaims = vi.hoisted(() => vi.fn());
const mockRelyingPartyInfo = vi.hoisted(() => ({
  current: {
    linkName: "RP Name",
    localized: {
      en: { name: "RP Service Portal" },
    },
  },
}));

// ────────────────────────────────────────────────
// Mocks
// ────────────────────────────────────────────────
const mockNavigate = vi.fn();
let mockDevOnlyFeature = true;
let mockLocationState = null;

vi.mock("react-router", async () => {
  const actual = await vi.importActual("react-router");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useLocation: () => ({ state: mockLocationState }),
    useParams: () => ({ language: "en", journeyType: "update" }),
  };
});

vi.mock("../../../components/Providers/useUser", () => ({
  useUser: () => ({
    state: {
      relyingPartyInfo: mockRelyingPartyInfo.current,
    },
  }),
}));

vi.mock("../api/inPersonIdentityVerificationApi", () => ({
  inPersonIdentityVerificationApi: {
    resendInPersonVerificationEmail: () =>
      mockResendInPersonVerificationEmail(),
    getLastEmailSentDate: () => Promise.resolve({ success: false }),
  },
}));

vi.mock("../api/identityVerificationApi", () => ({
  identityVerificationApi: {
    getClaims: mockGetClaims,
  },
}));

vi.mock("../../../utils/constants", () => ({
  get DEV_ONLY_FEATURE() {
    return mockDevOnlyFeature;
  },
  PAGES: {
    idvStartIdentityProofingPage: "IdvStartIdentityProofingPage",
  },
  VITE_ENVIRONMENTS: { dev: "development", test: "test" },
}));

vi.mock("../../../utils/routeHelpers", () => ({
  path: (page, { language, journeyType } = {}) => {
    const lang = language ?? "en";
    const jType = journeyType ? `/${journeyType}` : "";

    return `/${lang}/identity-verification${jType}`;
  },
}));

vi.mock("@gcds-core/components-react", () => ({
  GcdsContainer: ({ children }) => <div>{children}</div>,
  GcdsGrid: ({ children }) => <div>{children}</div>,
  GcdsDetails: ({ children, detailsTitle }) => (
    <details>
      <summary>{detailsTitle}</summary>
      {children}
    </details>
  ),
  GcdsHeading: ({ children, tag }) => {
    const Tag = tag ?? "h2";
    return <Tag>{children}</Tag>;
  },
  GcdsText: ({ children }) => <p>{children}</p>,
  GcdsNotice: ({ children, noticeTitle, noticeRole }) => (
    <div data-testid="gcds-notice" data-role={noticeRole}>
      <span>{noticeTitle}</span>
      {children}
    </div>
  ),
  GcdsButton: ({ children, onGcdsClick, buttonRole, buttonId }) => (
    <button
      data-testid={
        buttonId ??
        (buttonRole === "danger"
          ? "reset-method-button"
          : "resend-email-button")
      }
      onClick={(e) => onGcdsClick?.(e)}
    >
      {children}
    </button>
  ),
}));

// ────────────────────────────────────────────────
// Tests
// ────────────────────────────────────────────────
describe("InPersonProofingInProgress", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDevOnlyFeature = true;
    mockLocationState = null;
    mockRelyingPartyInfo.current = {
      linkName: "RP Name",
      localized: {
        en: { name: "RP Service Portal" },
      },
    };
    mockResendInPersonVerificationEmail.mockResolvedValue({
      success: true,
      data: { sentAt: "2026-07-20T18:00:00+00:00" },
    });
    mockGetClaims.mockResolvedValue({
      status: "in_progress",
      verification_provider: "canada_post",
    });
  });

  it("renders the heading with relying party name", async () => {
    render(<InPersonProofingInProgress />);

    expect(
      await screen.findByRole("heading", {
        name: "RP Service Portal needs you to verify your identity",
        level: 1,
      }),
    ).toBeInTheDocument();
    expect(mockGetClaims).toHaveBeenCalledOnce();
  });

  it("reuses claims passed from Profile Home without fetching again", async () => {
    mockLocationState = {
      claims: {
        status: "pending",
        case_id: "case-123",
        verification_provider: "service_canada",
      },
    };
    render(<InPersonProofingInProgress />);

    expect(
      await screen.findByText(
        "You're partway through proofing in person with Service Canada",
      ),
    ).toBeInTheDocument();
    expect(mockGetClaims).not.toHaveBeenCalled();
  });

  it("uses the generic heading when the relying party name is unavailable", async () => {
    mockRelyingPartyInfo.current = null;
    render(<InPersonProofingInProgress />);

    expect(
      await screen.findByRole("heading", {
        name: "Verify your identity",
        level: 1,
      }),
    ).toBeInTheDocument();
  });

  it.each([
    ["canada_post", "Canada Post"],
    ["service_canada", "Service Canada"],
  ])("shows warning notice content for %s", async (provider, providerName) => {
    mockGetClaims.mockResolvedValue({
      status: "in_progress",
      verification_provider: provider,
    });
    render(<InPersonProofingInProgress />);

    expect(await screen.findByTestId("gcds-notice")).toHaveAttribute(
      "data-role",
      "warning",
    );
    expect(
      await screen.findByText(
        `You're partway through proofing in person with ${providerName}`,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        new RegExp(
          `Look for an email sent by CanadaLogin with instructions to verify your identity at a ${providerName} location`,
        ),
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        `Changed your mind about in-person proofing at ${providerName}? You can reset and choose a different method instead.`,
      ),
    ).toBeInTheDocument();
  });

  it("redirects cases without a supported in-person provider", async () => {
    mockGetClaims.mockResolvedValue({
      status: "in_progress",
      verification_provider: "online",
    });
    render(<InPersonProofingInProgress />);

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        "/en/identity-verification/update",
        { replace: true },
      );
    });
    expect(
      screen.queryByText("RP Service Portal needs you to verify your identity"),
    ).not.toBeInTheDocument();
  });

  it("redirects a supported provider when its case is no longer active", async () => {
    mockGetClaims.mockResolvedValue({
      status: "verified",
      verification_provider: "service_canada",
    });
    render(<InPersonProofingInProgress />);

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        "/en/identity-verification/update",
        { replace: true },
      );
    });
    expect(
      screen.queryByText("RP Service Portal needs you to verify your identity"),
    ).not.toBeInTheDocument();
  });

  it("navigates to start IDV route with journey type when reset button is clicked", async () => {
    render(<InPersonProofingInProgress />);

    fireEvent.click(await screen.findByTestId("reset-method-button"));

    expect(mockNavigate).toHaveBeenCalledWith(
      "/en/identity-verification/update",
    );
  });

  it("resends the existing verification email", async () => {
    render(<InPersonProofingInProgress />);

    fireEvent.click(await screen.findByTestId("resend-email-button"));

    expect(mockResendInPersonVerificationEmail).toHaveBeenCalledOnce();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("uses sentAt from API response for the notice date when resending", async () => {
    mockResendInPersonVerificationEmail.mockResolvedValue({
      success: true,
      data: { sentAt: "2026-07-20T18:00:00+00:00" },
    });

    render(<InPersonProofingInProgress />);

    fireEvent.click(await screen.findByTestId("resend-email-button"));

    const dateTexts = await screen.findAllByText(/July 20, 2026/);
    expect(dateTexts.length).toBeGreaterThan(0);
  });

  it("renders the completed proofing collapsible header", async () => {
    render(<InPersonProofingInProgress />);

    expect(
      await screen.findByText("Already verified your identity in-person?"),
    ).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalledWith(
      expect.stringContaining("details-confirmation"),
    );
  });

  it("shows provider-specific guidance when the completed proofing details open", async () => {
    render(<InPersonProofingInProgress />);

    fireEvent.click(
      await screen.findByText("Already verified your identity in-person?"),
    );

    expect(
      await screen.findByText(
        "If you had already completed in-person proofing at Canada Post, you should have received a confirmation email. If this is missing that means something went wrong and you may need to choose another method.",
      ),
    ).toBeInTheDocument();
  });
});
