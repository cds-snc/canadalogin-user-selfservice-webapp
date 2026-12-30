import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ConfirmIdentityDetails from "../ConfirmIdentityDetails";
import { identityVerificationApi } from "../api/identityVerificationApi";
import i18n from "../../../i18n/test";

const mockNavigate = vi.fn();
let mockDevOnlyFeature = true;
let mockJourneyType;
let mockUserState = {
  userProfile: {
    name: {
      formatted: "Jane Doe",
    },
  },
};
const mockIdvFeatureAccess = { enabled: false };

vi.mock("react-router", async () => {
  const actual = await vi.importActual("react-router");
  return {
    ...actual,
    useParams: () => ({ language: "en", journeyType: mockJourneyType }),
    useNavigate: () => mockNavigate,
  };
});

vi.mock("../api/identityVerificationApi", () => ({
  identityVerificationApi: {
    getClaims: vi.fn().mockResolvedValue({
      status: "verified",
      verification_provider: "bluink",
      verified_claims: {
        verification: {
          time: "2026-01-27T00:00:00Z",
        },
      },
    }),
    getPostIdvRedirectUrl: vi.fn().mockResolvedValue({
      data: { redirect_url: "https://rp.example.com/service/return" },
    }),
  },
}));

vi.mock("../../../components/Providers/useUser", () => ({
  useUser: () => ({
    state: mockUserState,
    refreshIdentityVerificationClaims: identityVerificationApi.getClaims,
  }),
}));

vi.mock("../../../hooks/useIdvFeatureAccess", () => ({
  useIdvFeatureAccess: () => mockIdvFeatureAccess.enabled,
}));

vi.mock("../../../utils/constants", () => ({
  get DEV_ONLY_FEATURE() {
    return mockDevOnlyFeature;
  },
  PAGES: {
    editProfileNamePage: "EditProfileNamePage",
    editEmailPage: "EditEmailPage",
    editContactPhoneNumberPage: "EditContactPhoneNumberPage",
    idvStartIdentityProofingPage: "IdvStartIdentityProofingPage",
  },
  VITE_ENVIRONMENTS: { local: "local", dev: "dev" },
}));

vi.mock("../../../utils/routeHelpers", () => ({
  path: (pageId, params) => `/${params.language}/${pageId}`,
}));

vi.mock("../../LanguagePreference/components/ViewLanguagePreference", () => ({
  default: () => <div>Language preferences</div>,
}));

vi.mock("@gcds-core/components-react", () => ({
  GcdsContainer: ({ children, role }) => <div role={role}>{children}</div>,
  GcdsGrid: ({ children }) => <div>{children}</div>,
  GcdsHeading: ({ children, tag }) => {
    const Tag = tag ?? "h2";
    return <Tag>{children}</Tag>;
  },
  GcdsText: ({ children }) => <p>{children}</p>,
  GcdsLink: ({ children, href, onGcdsClick }) => (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();
        onGcdsClick?.({
          preventDefault: vi.fn(),
          detail: href,
        });
      }}
    >
      {children}
    </a>
  ),
  GcdsButton: ({ children, onGcdsClick, buttonRole }) => (
    <button
      data-testid={buttonRole === "secondary" ? "secondary-button" : "button"}
      onClick={(event) => onGcdsClick?.(event)}
    >
      {children}
    </button>
  ),
  GcdsIcon: ({ name, className, size }) => (
    <span data-testid={`icon-${name}`} className={className} data-size={size}>
      {name}
    </span>
  ),
  GcdsNotice: ({ children, type, noticeTitle, noticeTitleTag }) => {
    const TitleTag = noticeTitleTag ?? "h2";
    return (
      <div data-testid={`notice-${type}`}>
        {noticeTitle ? <TitleTag>{noticeTitle}</TitleTag> : null}
        {children}
      </div>
    );
  },
}));

describe("ConfirmIdentityDetails", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage("en");
    mockDevOnlyFeature = true;
    mockIdvFeatureAccess.enabled = false;
    mockJourneyType = undefined;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        ...window.location,
        assign: vi.fn(),
      },
    });
    mockUserState = {
      userProfile: {
        name: {
          formatted: "Jane Doe",
        },
      },
      relyingPartyInfo: {
        linkName: "CRA",
        url: "https://rp.example.com/service",
        localized: {
          en: { name: "CRA", url: "https://rp.example.com/service" },
        },
      },
    };
  });

  it("renders the core page sections", () => {
    render(<ConfirmIdentityDetails />);

    expect(
      screen.getByRole("heading", {
        name: "Saved to your CanadaLogin",
      }),
    ).toBeInTheDocument();
  });

  it("shows the existing RP success notice with the mapped method", async () => {
    render(<ConfirmIdentityDetails />);

    expect(screen.getByText("Success")).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.getByText(
          "You verified your identity with Self-photo and ID check.",
        ),
      ).toBeInTheDocument();
    });
  });

  it("refreshes shared claims after completing verification", async () => {
    render(<ConfirmIdentityDetails />);

    await waitFor(() => {
      expect(identityVerificationApi.getClaims).toHaveBeenCalledOnce();
    });
  });

  it("uses other mapped provider names in the success notice", async () => {
    identityVerificationApi.getClaims.mockResolvedValueOnce({
      status: "verified",
      verification_method: "online",
      verification_provider: "canada_post",
      source_display: null,
      verified_claims: {
        verification: {
          time: "2026-01-27T00:00:00Z",
        },
      },
    });

    render(<ConfirmIdentityDetails />);

    await waitFor(() => {
      expect(
        screen.getByText("You verified your identity with Canada Post."),
      ).toBeInTheDocument();
    });
  });

  it("shows the new no-RP success notice when RP details are missing", () => {
    mockUserState = {
      ...mockUserState,
      relyingPartyInfo: null,
    };

    render(<ConfirmIdentityDetails />);

    expect(
      screen.getByText("Your CanadaLogin has succesfully saved your changes"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Continue with accessing the service"),
    ).toBeInTheDocument();
  });

  it("redirects to the stored RP target when Continue is clicked", async () => {
    mockJourneyType = "required";

    render(<ConfirmIdentityDetails />);

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => {
      expect(identityVerificationApi.getPostIdvRedirectUrl).toHaveBeenCalled();
      expect(window.location.assign).toHaveBeenCalledWith(
        "https://rp.example.com/service/return",
      );
    });
  });

  it("renders one verified-date badge in the information card", async () => {
    await i18n.changeLanguage("fr");
    mockIdvFeatureAccess.enabled = true;
    identityVerificationApi.getClaims.mockResolvedValueOnce({
      status: "verified",
      verified_claims: {
        verification: {
          time: new Date(2000, 0, 1, 12).toISOString(),
        },
      },
    });

    const { container } = render(<ConfirmIdentityDetails />);

    await waitFor(() => {
      const badges = container.querySelectorAll(".verifiedBadge");
      expect(badges).toHaveLength(1);
      const badge = badges[0].querySelector(".verifiedText");
      expect(badge).toHaveTextContent("Date de vérification: 1er janvier 2000");
      expect(badge.querySelector("sup")).toHaveTextContent("er");
    });
  });
});
