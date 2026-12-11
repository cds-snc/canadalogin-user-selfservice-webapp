import "@testing-library/jest-dom/vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import ProfileHome from "../../../components/Manage/ProfileHome";
import i18n from "../../../i18n/test";

const mockNavigate = vi.fn();
let mockDevOnlyFeature = true;
let mockIdvFeatureAccess = true;
let mockLocationState = null;
const mockGetClaims = vi.hoisted(() => vi.fn());

vi.mock("react-router", async () => {
  const actual = await vi.importActual("react-router");
  return {
    ...actual,
    useParams: () => ({ language: "en" }),
    useNavigate: () => mockNavigate,
    useLocation: () => ({ state: mockLocationState }),
  };
});

vi.mock("../../../components/Providers/useUser", () => ({
  useUser: () => ({
    state: {
      userProfile: {
        userName: "test@example.com",
        contactNumber: "+15551234567",
        name: {
          givenName: "Jane",
          familyName: "Doe",
          formatted: "Jane Doe",
        },
      },
    },
    dispatch: vi.fn(),
  }),
}));

vi.mock("../../../hooks/useIdvFeatureAccess", () => ({
  useIdvFeatureAccess: () => mockIdvFeatureAccess,
}));

vi.mock("../../../utils/constants", () => ({
  get DEV_ONLY_FEATURE() {
    return mockDevOnlyFeature;
  },
  PAGES: {
    editEmailPage: "editEmailPage",
    idvStartIdentityProofingPage: "idvStartIdentityProofingPage",
    idvInPersonProofingInProgressPage: "idvInPersonProofingInProgressPage",
  },
  VITE_ENVIRONMENTS: { local: "local", dev: "dev", test: "test" },
}));

vi.mock("../../../config", () => ({
  default: {
    get environment() {
      return mockDevOnlyFeature ? "dev" : "prod";
    },
  },
}));

vi.mock("../../../utils/routeHelpers", () => ({
  path: vi.fn((page) =>
    page === "editEmailPage" ? "/en/update-email" : `/en/${page}`,
  ),
}));

vi.mock("../../../features/IDV/api/identityVerificationApi", () => ({
  identityVerificationApi: {
    getClaims: mockGetClaims,
  },
}));

vi.mock("@gcds-core/components-react", () => ({
  GcdsContainer: ({ children, role, ...props }) => (
    <div role={role} {...props}>
      {children}
    </div>
  ),
  GcdsGrid: ({ children, ...props }) => <div {...props}>{children}</div>,
  GcdsHeading: ({ children, tag, ...props }) => {
    const Tag = tag ?? "h2";
    return <Tag {...props}>{children}</Tag>;
  },
  GcdsText: ({ children }) => <p>{children}</p>,
  GcdsButton: ({ children, onGcdsClick }) => (
    <button onClick={onGcdsClick}>{children}</button>
  ),
  GcdsNotice: ({ children, ...props }) => <div {...props}>{children}</div>,
  GcdsLink: ({ children, href, onGcdsClick }) => (
    <a
      data-testid="gcds-link"
      href={href}
      onClick={(e) => {
        e.preventDefault();
        onGcdsClick?.({ detail: href, preventDefault: e.preventDefault });
      }}
    >
      {children}
    </a>
  ),
}));

vi.mock("../../../components/Badges/VerifiedBadge", () => ({
  default: ({ text }) => <span data-testid="verified-badge">{text}</span>,
}));

vi.mock(
  "../../../features/ContactPhoneNumber/components/ViewContactPhoneNumber",
  () => ({
    default: () => <div data-testid="view-contact-phone-number" />,
  }),
);

vi.mock("../../../features/ProfileName/components/ViewProfileNameCard", () => ({
  default: () => <div data-testid="view-name-card" />,
}));

vi.mock(
  "../../../features/LanguagePreference/components/ViewLanguagePreference",
  () => ({
    default: () => <div data-testid="view-language-preferences" />,
  }),
);

vi.mock("../../../features/IDV/ProvenInformationCard", () => ({
  default: () => <div data-testid="proven-information-card" />,
}));

vi.mock(
  "../../../features/IDV/components/CompleteIdentityProofingNotice",
  async (importOriginal) => {
    const { default: Notice } = await importOriginal();
    return {
      default: (props) => (
        <div data-testid="idv-complete-notice">
          <Notice {...props} />
        </div>
      ),
    };
  },
);

vi.mock("../../../features/IDV/components/IdentityInfoSuccessNotice", () => ({
  default: ({ showIDVSuccessNotice }) =>
    showIDVSuccessNotice ? <div data-testid="idv-success-notice" /> : null,
}));

describe("ProfileHome", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockDevOnlyFeature = true;
    mockIdvFeatureAccess = true;
    mockLocationState = null;
    await i18n.changeLanguage("en");
    mockGetClaims.mockResolvedValue({
      status: "verified",
      case_id: "case-123",
      verified_claims: {
        verification: { time: "2026-01-27T12:00:00Z" },
        claims: {
          given_name: "Jane",
          family_name: "Doe",
        },
      },
    });
  });

  it("renders the main container with role=main", () => {
    render(<ProfileHome />);
    expect(screen.getByRole("main")).toBeInTheDocument();
  });

  it("renders the page title", () => {
    render(<ProfileHome />);
    expect(
      screen.getByRole("heading", { name: "Personal information" }),
    ).toBeInTheDocument();
  });

  it("focuses the page title when returning from language preferences", () => {
    mockIdvFeatureAccess = false;
    mockLocationState = { focusPageHeading: true };

    render(<ProfileHome />);

    expect(
      screen.getByRole("heading", { name: "Personal information" }),
    ).toHaveFocus();
  });

  it("renders the Contact information section", () => {
    render(<ProfileHome />);
    expect(
      screen.getByRole("heading", { name: "Contact details" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("view-name-card")).toBeInTheDocument();
    expect(
      screen.queryByText("This name is used for display purposes only"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("view-contact-phone-number")).toBeInTheDocument();
  });

  it("renders the Communication section", () => {
    render(<ProfileHome />);
    expect(
      screen.getByRole("heading", { name: "Communication" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("view-language-preferences")).toBeInTheDocument();
  });

  it("renders the email with change link when DEV_ONLY_FEATURE is true", () => {
    render(<ProfileHome />);
    expect(screen.getByText("test@example.com")).toBeInTheDocument();
    expect(screen.getByTestId("gcds-link")).toHaveTextContent("Change");
  });

  it("renders the edit email link when DEV_ONLY_FEATURE is false", () => {
    mockDevOnlyFeature = false;
    render(<ProfileHome />);
    expect(screen.getByTestId("gcds-link")).toHaveTextContent("Change");
  });

  it("renders the Proven information section when IDV access is enabled", async () => {
    render(<ProfileHome />);
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Identity details" }),
      ).toBeInTheDocument();
      expect(screen.getByTestId("proven-information-card")).toBeInTheDocument();
      expect(
        screen.queryByTestId("idv-complete-notice"),
      ).not.toBeInTheDocument();
    });
  });

  it("does not render IDV content until identity claims are fetched", async () => {
    let resolveClaims;
    const claimsPromise = new Promise((resolve) => {
      resolveClaims = resolve;
    });
    mockGetClaims.mockReturnValue(claimsPromise);

    render(<ProfileHome />);

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByTestId("idv-success-notice")).not.toBeInTheDocument();
    expect(screen.queryByTestId("idv-complete-notice")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("proven-information-card"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Identity details" }),
    ).not.toBeInTheDocument();

    await act(async () => {
      resolveClaims({
        status: "verified",
        case_id: "case-123",
        verified_claims: {
          verification: { time: "2026-01-27T12:00:00Z" },
          claims: { given_name: "Jane", family_name: "Doe" },
        },
      });
    });

    expect(screen.getByTestId("proven-information-card")).toBeInTheDocument();
  });

  it("hides the Proven information section when IDV access is disabled", () => {
    mockIdvFeatureAccess = false;
    render(<ProfileHome />);
    expect(screen.queryByTestId("idv-complete-notice")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Identity details" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("proven-information-card"),
    ).not.toBeInTheDocument();
  });

  it("renders the IDV success notice when location state enables it and IDV access is enabled", async () => {
    mockLocationState = { showIDVSuccessNotice: true };
    render(<ProfileHome />);
    await waitFor(() => {
      expect(screen.getByTestId("idv-success-notice")).toBeInTheDocument();
    });
  });

  it("hides the complete identity proofing notice when location state enables success notice", () => {
    mockLocationState = { showIDVSuccessNotice: true };
    render(<ProfileHome />);
    expect(screen.queryByTestId("idv-complete-notice")).not.toBeInTheDocument();
  });

  it("hides the IDV success notice when showIDVSuccessNotice is false", () => {
    render(<ProfileHome />);
    expect(screen.queryByTestId("idv-success-notice")).not.toBeInTheDocument();
  });

  it("shows only IdentityInfoSuccessNotice when location state enables success notice", async () => {
    mockLocationState = { showIDVSuccessNotice: true };
    render(<ProfileHome />);
    await waitFor(() => {
      expect(screen.getByTestId("idv-success-notice")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("idv-complete-notice")).not.toBeInTheDocument();
  });

  it("shows only CompleteIdentityProofingNotice when location state does not enable success notice", async () => {
    mockLocationState = { showIDVSuccessNotice: false };
    mockGetClaims.mockResolvedValue({ status: "pending", case_id: "case-123" });
    render(<ProfileHome />);
    await waitFor(() => {
      expect(screen.getByTestId("idv-complete-notice")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("idv-success-notice")).not.toBeInTheDocument();
  });

  it.each(["pending", "in_progress"])(
    "loads claims once and reuses stored %s claims when completing identity proofing",
    async (status) => {
      const claims = {
        status,
        case_id: "case-123",
        verification_provider: "canada_post",
      };
      mockGetClaims.mockResolvedValue(claims);
      render(<ProfileHome />);

      fireEvent.click(
        await screen.findByRole("button", {
          name: i18n.t("idv:CompleteIdentityProofing.noticeCta"),
        }),
      );

      expect(mockGetClaims).toHaveBeenCalledOnce();
      expect(mockNavigate).toHaveBeenCalledWith(
        "/en/idvInPersonProofingInProgressPage",
        { state: { claims } },
      );
    },
  );

  it("hides the IDV success notice when IDV access is disabled", () => {
    mockIdvFeatureAccess = false;
    mockLocationState = { showIDVSuccessNotice: true };
    render(<ProfileHome />);
    expect(screen.queryByTestId("idv-success-notice")).not.toBeInTheDocument();
  });
});
