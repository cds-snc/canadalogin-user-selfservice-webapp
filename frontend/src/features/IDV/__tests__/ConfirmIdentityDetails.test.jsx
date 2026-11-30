import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ConfirmIdentityDetails from "../ConfirmIdentityDetails";
import { identityVerificationApi } from "../api/identityVerificationApi";

const mockNavigate = vi.fn();
let mockDevOnlyFeature = true;
let mockJourneyType;
let mockLocationState;
let mockUserState = {
  userProfile: {
    name: {
      formatted: "Jane Doe",
    },
  },
};

vi.mock("react-router", async () => {
  const actual = await vi.importActual("react-router");
  return {
    ...actual,
    useParams: () => ({ language: "en", journeyType: mockJourneyType }),
    useNavigate: () => mockNavigate,
    useLocation: () => ({ state: mockLocationState }),
  };
});

vi.mock("../api/identityVerificationApi", () => ({
  identityVerificationApi: {
    getClaims: vi.fn().mockResolvedValue({
      status: "verified",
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
    dispatch: vi.fn(),
  }),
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
    ProfileHome: "ProfileHome",
    dataTransparencyPage: "DataTransparencyPage",
  },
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
  beforeEach(() => {
    vi.clearAllMocks();
    mockDevOnlyFeature = true;
    mockJourneyType = undefined;
    mockLocationState = undefined;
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

  it("renders nothing when DEV_ONLY_FEATURE is false", () => {
    mockDevOnlyFeature = false;

    const { container } = render(<ConfirmIdentityDetails />);

    expect(container).toBeEmptyDOMElement();
  });

  it("renders the core page sections", () => {
    render(<ConfirmIdentityDetails />);

    expect(
      screen.getByRole("heading", {
        name: "Saved to your CanadaLogin",
      }),
    ).toBeInTheDocument();
  });

  it("shows sample review details for the mock QR journey without fetching real claims", () => {
    mockLocationState = { mockProofing: true, idType: "passport" };
    render(<ConfirmIdentityDetails />);

    expect(screen.getByText("Alex Morgan")).toBeInTheDocument();
    expect(screen.getByText("August 14, 1992")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Address" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("123 Example Street, Ottawa, ON K1A 0B1, Canada"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Source of information" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Canadian Passport")).toBeInTheDocument();
    expect(
      screen.queryByText("Ontario driver's licence"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Expires August 14, 2030/),
    ).not.toBeInTheDocument();
    expect(identityVerificationApi.getClaims).not.toHaveBeenCalled();
  });

  it("continues fetching real claims for journeys that did not use the mock QR code", async () => {
    render(<ConfirmIdentityDetails />);

    await waitFor(() =>
      expect(identityVerificationApi.getClaims).toHaveBeenCalledOnce(),
    );
    expect(screen.queryByText("Alex Morgan")).toBeInTheDocument();
  });

  it("shows the existing RP success notice when RP details are available", () => {
    render(<ConfirmIdentityDetails />);

    expect(screen.getByText("Success")).toBeInTheDocument();
    expect(
      screen.getByText(/^You verified your identity with .+\.$/),
    ).toBeInTheDocument();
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
      screen.getByText(/You verified your identity with/),
    ).toBeInTheDocument();
  });

  it("redirects to the data transparency page when Continue is clicked", async () => {
    mockJourneyType = "required";

    render(<ConfirmIdentityDetails />);

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        "/en/DataTransparencyPage",
        undefined,
      );
    });
  });
});
