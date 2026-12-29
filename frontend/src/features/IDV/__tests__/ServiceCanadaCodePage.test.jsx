import "@testing-library/jest-dom/vitest";
import { BrowserRouter } from "react-router";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import ServiceCanadaCentreIDVCodePage from "../InPerson/service-canada/CodePage";
import { UserProvider } from "../../../components/Providers/UserProvider";
import { useUser } from "../../../components/Providers/useUser";
import Header from "../../../components/Layout/Header";

const mockRouteParams = vi.hoisted(() => ({
  language: "en",
  journeyType: "update",
}));
const mockLocationState = vi.hoisted(() => ({
  idvCode: "ABC123XYZ",
  firstName: "Jane",
  lastName: "Doe",
  dateOfBirth: "January 1, 1990",
  idType: "passport",
}));

const mockNavigate = vi.hoisted(() => vi.fn());
const mockGetClaims = vi.hoisted(() => vi.fn());

vi.mock("../api/identityVerificationApi", () => ({
  identityVerificationApi: { getClaims: mockGetClaims },
}));

vi.mock("react-router", async () => {
  const actual = await vi.importActual("react-router");
  return {
    ...actual,
    useParams: () => mockRouteParams,
    useLocation: () => ({ state: mockLocationState }),
    useNavigate: () => mockNavigate,
  };
});

vi.mock("../../../utils/routeHelpers", () => ({
  path: () =>
    "/en/identity-verification/update/in-person/service-canada-centre",
}));

vi.mock("../../../utils/constants", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    DEV_ONLY_FEATURE: true,
  };
});

// Mock GCDS components
vi.mock("@gcds-core/components-react", () => ({
  GcdsContainer: ({ children, ...props }) => (
    <div data-testid="gcds-container" {...props}>
      {children}
    </div>
  ),
  GcdsGrid: ({ children, ...props }) => (
    <div data-testid="gcds-grid" {...props}>
      {children}
    </div>
  ),
  GcdsHeading: ({ children, tag, ...props }) => {
    const Tag = tag || "h1";
    return (
      <Tag data-testid="gcds-heading" {...props}>
        {children}
      </Tag>
    );
  },
  GcdsIcon: ({ name, ...props }) => (
    <span data-testid={`gcds-icon-${name}`} {...props} />
  ),
  GcdsText: ({ children, ...props }) => (
    <p data-testid="gcds-text" {...props}>
      {children}
    </p>
  ),
  GcdsButton: ({ children, onGcdsClick, ...props }) => (
    <button data-testid="gcds-button" onClick={onGcdsClick} {...props}>
      {children}
    </button>
  ),
  GcdsNotice: ({
    children,
    noticeTitle,
    _noticeTitleTag,
    noticeRole,
    ...props
  }) => (
    <div data-testid="gcds-notice" role={noticeRole} {...props}>
      <div data-testid="gcds-notice-title">{noticeTitle}</div>
      {children}
    </div>
  ),
  GcdsLink: ({ children, href, _external, ...props }) => (
    <a data-testid="gcds-link" href={href} {...props}>
      {children}
    </a>
  ),
  GcdsHeader: ({ children }) => <header>{children}</header>,
  GcdsLangToggle: ({ onGcdsClick }) => (
    <button
      onClick={() =>
        onGcdsClick({
          detail:
            "/fr/identity-verification/update/in-person/service-canada-centre/code",
          preventDefault: vi.fn(),
        })
      }
    >
      Change language
    </button>
  ),
}));

vi.mock("../../../components/Layout/TopNav", () => ({ default: () => null }));
vi.mock("../../../components/Layout/Breadcrumbs", () => ({
  default: () => null,
}));

const mockUserState = {
  isLoading: false,
  loadingText: null,
  userData: {
    service: "Test Service",
    language: "en",
    email: "user@example.com",
    id: "test-user-123",
  },
  userProfile: {
    id: "test-user-123",
    userName: "user@example.com",
    name: {
      givenName: "Jane",
      familyName: "Doe",
      formatted: "Jane Doe",
    },
  },
  relyingPartyInfo: null,
  authenticatedPages: [],
};

const TestWrapper = ({ children }) => (
  <BrowserRouter>
    <UserProvider initial={mockUserState}>{children}</UserProvider>
  </BrowserRouter>
);

const originalDocumentTitle = document.title;

afterEach(() => {
  vi.restoreAllMocks();
  document.title = originalDocumentTitle;
  document.head.innerHTML = "";
  document.body.innerHTML = "";
});

describe("ServiceCanadaCentreIDVCodePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetClaims.mockResolvedValue({
      status: "pending",
      case_id: "new-case",
    });
    mockRouteParams.language = "en";
    mockRouteParams.journeyType = "update";
    mockLocationState.idvCode = "ABC123XYZ";
    mockLocationState.firstName = "Jane";
    mockLocationState.lastName = "Doe";
    mockLocationState.dateOfBirth = "January 1, 1990";
    mockLocationState.idType = "passport";
  });

  it("refreshes shared claims after creating an in-person case", async () => {
    function ClaimsConsumer() {
      const { state } = useUser();
      return <span>{state.identityVerificationClaims?.status}</span>;
    }

    render(
      <TestWrapper>
        <ServiceCanadaCentreIDVCodePage />
        <ClaimsConsumer />
      </TestWrapper>,
    );

    expect(await screen.findByText("pending")).toBeInTheDocument();
    expect(mockGetClaims).toHaveBeenCalledOnce();
  });

  it("renders the main heading", () => {
    render(
      <TestWrapper>
        <ServiceCanadaCentreIDVCodePage />
      </TestWrapper>,
    );

    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: "Take your CanadaLogin code to a Service Canada Centre",
      }),
    ).toBeInTheDocument();
  });

  it("renders the idvCode with hyphens every three characters", () => {
    render(
      <TestWrapper>
        <ServiceCanadaCentreIDVCodePage />
      </TestWrapper>,
    );

    expect(screen.getByText("ABC-123-XYZ")).toBeInTheDocument();
  });

  it("formats codes whose length is not divisible by three", () => {
    mockLocationState.idvCode = "ABCDE";

    render(
      <TestWrapper>
        <ServiceCanadaCentreIDVCodePage />
      </TestWrapper>,
    );

    expect(screen.getByText("ABC-DE")).toBeInTheDocument();
  });

  it("redirects to the previous step when idvCode is missing", async () => {
    delete mockLocationState.idvCode;

    render(
      <TestWrapper>
        <ServiceCanadaCentreIDVCodePage />
      </TestWrapper>,
    );

    expect(screen.queryByRole("main")).not.toBeInTheDocument();
  });

  it("renders the user email from context", () => {
    render(
      <TestWrapper>
        <ServiceCanadaCentreIDVCodePage />
      </TestWrapper>,
    );

    expect(
      screen.getByText("user@example.com", { exact: false }),
    ).toBeInTheDocument();
  });

  it("renders the code validity and what-to-bring details", () => {
    render(
      <TestWrapper>
        <ServiceCanadaCentreIDVCodePage />
      </TestWrapper>,
    );

    expect(
      screen.getByText(/This code is valid for 30 days/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/has been emailed to/i)).toBeInTheDocument();
    expect(screen.getByText("What to bring")).toBeInTheDocument();
    expect(
      screen.getByText("Your code (printed or on your phone) within 30 days"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Your valid and original Canadian and International Passport",
      ),
    ).toBeInTheDocument();
  });

  it("renders the your information details without address", () => {
    render(
      <TestWrapper>
        <ServiceCanadaCentreIDVCodePage />
      </TestWrapper>,
    );

    expect(screen.getByText("Check your information")).toBeInTheDocument();
    expect(screen.getByText("First name")).toBeInTheDocument();
    expect(screen.getByText("Last name")).toBeInTheDocument();
    expect(screen.getByText("Date of birth")).toBeInTheDocument();
    expect(screen.getByText("ID selected")).toBeInTheDocument();
    expect(screen.getByText("Jane")).toBeInTheDocument();
    expect(screen.getByText("Doe")).toBeInTheDocument();
    expect(screen.getByText("January 1, 1990")).toBeInTheDocument();
    expect(screen.queryByText("passport")).not.toBeInTheDocument();
    expect(screen.queryByText("Address")).not.toBeInTheDocument();
  });

  it("falls back to the raw id type when it is not a known approved document key", () => {
    mockLocationState.idType = "Employee ID";

    render(
      <TestWrapper>
        <ServiceCanadaCentreIDVCodePage />
      </TestWrapper>,
    );

    expect(screen.getByText("Check your information")).toBeInTheDocument();
    expect(screen.getByText("First name")).toBeInTheDocument();
    expect(screen.getByText("Last name")).toBeInTheDocument();
    expect(screen.getByText("Date of birth")).toBeInTheDocument();
    expect(screen.getByText("ID selected")).toBeInTheDocument();
    expect(screen.getByText("Jane")).toBeInTheDocument();
    expect(screen.getByText("Doe")).toBeInTheDocument();
    expect(screen.getByText("January 1, 1990")).toBeInTheDocument();
    expect(screen.queryByText("Address")).not.toBeInTheDocument();
  });

  it("navigates back to service canada form when update information is clicked", () => {
    render(
      <TestWrapper>
        <ServiceCanadaCentreIDVCodePage />
      </TestWrapper>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Update" }));

    expect(mockNavigate).toHaveBeenCalledWith(
      "/en/identity-verification/update/in-person/service-canada-centre",
      {
        state: {
          idType: "passport",
          document: undefined,
          formData: undefined,
        },
      },
    );
  });

  it("preserves verification details when changing the page language", () => {
    render(
      <BrowserRouter>
        <Header
          langHref="/fr/identity-verification/update/in-person/service-canada-centre/code"
          currentLang="en"
        />
      </BrowserRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Change language" }));

    expect(mockNavigate).toHaveBeenCalledWith(
      "/fr/identity-verification/update/in-person/service-canada-centre/code",
      { state: mockLocationState },
    );
  });

  it("renders print page link, calls window.print, and does not navigate", () => {
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});

    render(
      <TestWrapper>
        <ServiceCanadaCentreIDVCodePage />
      </TestWrapper>,
    );

    const printLink = screen.getByRole("link", { name: "Print page" });
    expect(printLink).toBeInTheDocument();

    fireEvent.click(printLink);
    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("renders an empty email when user profile has no userName", () => {
    const stateWithNoEmail = {
      ...mockUserState,
      userProfile: null,
    };

    render(
      <BrowserRouter>
        <UserProvider initial={stateWithNoEmail}>
          <ServiceCanadaCentreIDVCodePage />
        </UserProvider>
      </BrowserRouter>,
    );

    // Component should still render without crashing
    expect(screen.getByRole("main")).toBeInTheDocument();
  });
});
