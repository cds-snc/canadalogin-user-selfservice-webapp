import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import OnlineVerificationInfo from "../Online/OnlineVerificationInfo";

// ────────────────────────────────────────────────
// Mocks
// ────────────────────────────────────────────────
const mockNavigate = vi.fn();
const mockDispatch = vi.fn();
const mockPostOnlineIdentityVerification = vi.hoisted(() => vi.fn());
let mockDevOnlyFeature = true;

vi.mock("react-router", async () => {
  const actual = await vi.importActual("react-router");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useParams: () => ({ language: "en", journeyType: "update" }),
  };
});

vi.mock("../../../components/Providers/useUser", () => ({
  useUser: () => ({
    state: {
      userProfile: {
        id: "user-1",
        active: true,
        userName: "test@example.com",
        name: {
          givenName: "Existing",
          familyName: "User",
          formatted: "Existing User",
        },
      },
    },
    dispatch: mockDispatch,
  }),
}));

vi.mock("../../../utils/constants", async () => {
  const actual = await vi.importActual("../../../utils/constants");
  return {
    ...actual,
    get DEV_ONLY_FEATURE() {
      return mockDevOnlyFeature;
    },
    PAGES: {
      idvDetailsConfirmationPage: "IdvDetailsConfirmationPage",
      idvStartIdentityProofingPage: "IdvStartIdentityProofingPage",
    },
    VITE_ENVIRONMENTS: { dev: "development", test: "test" },
  };
});

vi.mock("../../../utils/routeHelpers", () => ({
  path: (_page, { language, journeyType } = {}) => {
    const jType = journeyType ? `/${journeyType}` : "";
    if (_page === "IdvStartIdentityProofingPage") {
      return `/${language ?? "en"}/identity-verification${jType}`;
    }
    return `/${language ?? "en"}/identity-verification${jType}/details-confirmation`;
  },
}));

vi.mock("../api/identityVerificationApi", async () => {
  const actual = await vi.importActual("../api/identityVerificationApi");
  return {
    ...actual,
    identityVerificationApi: {
      postOnlineIdentityVerification: mockPostOnlineIdentityVerification,
    },
  };
});

vi.mock("@gcds-core/components-react", () => ({
  GcdsContainer: ({ children }) => <div>{children}</div>,
  GcdsGrid: ({ children, columns, columnsDesktop }) => (
    <div data-columns={columns} data-columns-desktop={columnsDesktop}>
      {children}
    </div>
  ),
  GcdsText: ({ children }) => <p>{children}</p>,
  GcdsHeading: ({ children, tag }) => {
    const Tag = tag ?? "h2";
    return <Tag>{children}</Tag>;
  },
  GcdsButton: ({ children, onClick, onGcdsClick, buttonRole }) => (
    <button
      data-testid={
        buttonRole === "secondary" ? "back-button" : "continue-button"
      }
      onClick={(event) => {
        onGcdsClick?.(event);
        onClick?.(event);
      }}
    >
      {children}
    </button>
  ),
  GcdsDetails: ({ children, detailsTitle }) => (
    <details>
      <summary>{detailsTitle}</summary>
      {children}
    </details>
  ),
  GcdsLink: ({ children, href, external }) => (
    <a href={href} target={external ? "_blank" : undefined}>
      {children}
    </a>
  ),
  GcdsNotice: ({ children, noticeTitle }) => (
    <div data-testid="gcds-notice">
      <span>{noticeTitle}</span>
      {children}
    </div>
  ),
}));

// ────────────────────────────────────────────────
// Tests
// ────────────────────────────────────────────────
describe("OnlineVerificationInfo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDevOnlyFeature = true;
    mockPostOnlineIdentityVerification.mockResolvedValue({
      case_id: "verification-123",
      status: "in_progress",
      online_verification_url: undefined,
    });
  });

  it("renders the main heading", () => {
    render(<OnlineVerificationInfo />);

    expect(
      screen.getByRole("heading", {
        name: "Get ready for self-photo and ID check",
      }),
    ).toBeInTheDocument();
  });

  it("renders the follow steps instruction", () => {
    render(<OnlineVerificationInfo />);

    expect(
      screen.getByText("Follow the steps to complete the process"),
    ).toBeInTheDocument();
  });

  it("renders all four steps", () => {
    render(<OnlineVerificationInfo />);

    expect(
      screen.getByText(
        "Use your phone camera and allow the camera permission when asked.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Position yourself for a self-photo, it will be taken automatically.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Take a photo of a government issued photo ID, the photo will also be taken automatically,",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Confirm that your details were captured correctly and submit for verification.",
      ),
    ).toBeInTheDocument();
  });

  it("renders the plan for time text", () => {
    render(<OnlineVerificationInfo />);

    expect(
      screen.getByText(
        "This process will take a few minutes to complete and you will get your result instantly.",
      ),
    ).toBeInTheDocument();
  });

  it("renders the list of acceptable IDs details element", () => {
    render(<OnlineVerificationInfo />);

    const matches = screen.getAllByText("List of acceptable IDs");
    expect(matches.length).toBeGreaterThanOrEqual(1);
  });

  it("renders the list of acceptable IDs as a summary inside a details element", () => {
    const { container } = render(<OnlineVerificationInfo />);

    const summary = container.querySelector("summary");
    expect(summary).toBeInTheDocument();
    expect(summary).toHaveTextContent("List of acceptable IDs");
  });

  it("renders the Continue and Back buttons", () => {
    render(<OnlineVerificationInfo />);

    expect(screen.getByTestId("continue-button")).toHaveTextContent("Continue");
    expect(screen.getByTestId("back-button")).toHaveTextContent(
      "Choose a different method",
    );
  });

  it("uses a single mobile column and two desktop columns for the action buttons", () => {
    render(<OnlineVerificationInfo />);

    const continueButton = screen.getByTestId("continue-button");
    const backButton = screen.getByTestId("back-button");
    const grid = continueButton.parentElement;

    expect(grid).toContainElement(backButton);
    expect(grid).toHaveAttribute("data-columns", "1fr");
    expect(grid).toHaveAttribute(
      "data-columns-desktop",
      "max-content max-content",
    );
  });

  it("calls navigate(-1) when Back button is clicked", () => {
    render(<OnlineVerificationInfo />);

    fireEvent.click(screen.getByTestId("back-button"));

    expect(mockNavigate).toHaveBeenCalledWith(-1);
  });

  it("calls navigate(-1) only once per back button click", () => {
    render(<OnlineVerificationInfo />);

    fireEvent.click(screen.getByTestId("back-button"));

    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it("calls online verification API when Continue button is clicked", async () => {
    render(<OnlineVerificationInfo />);

    fireEvent.click(screen.getByTestId("continue-button"));

    await waitFor(() => {
      expect(mockPostOnlineIdentityVerification).toHaveBeenCalledTimes(1);
    });
  });

  it("redirects to the verification error page when online verification fails", async () => {
    mockPostOnlineIdentityVerification.mockRejectedValue(
      new Error("idv-data-store unavailable"),
    );

    render(<OnlineVerificationInfo />);

    fireEvent.click(screen.getByTestId("continue-button"));

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        "/en/identity-verification/verification-error",
      );
    });
  });

  it("redirects to the verification error page when the verification URL is missing", async () => {
    render(<OnlineVerificationInfo />);

    fireEvent.click(screen.getByTestId("continue-button"));

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        "/en/identity-verification/verification-error",
      );
    });
  });

  it("renders the more information notice", () => {
    render(<OnlineVerificationInfo />);

    expect(screen.getByTestId("gcds-notice")).toBeInTheDocument();
    expect(screen.getByText("For more information")).toBeInTheDocument();
  });

  it("renders the more information notice before the action buttons", () => {
    render(<OnlineVerificationInfo />);

    const notice = screen.getByTestId("gcds-notice");
    const continueButton = screen.getByTestId("continue-button");

    expect(
      notice.compareDocumentPosition(continueButton) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("renders the learn more link in the notice", () => {
    render(<OnlineVerificationInfo />);

    expect(
      screen.getByText("Learn more about how self-photo and ID check works"),
    ).toBeInTheDocument();
  });

  it("renders the learn more link as an external link", () => {
    render(<OnlineVerificationInfo />);

    const link = screen.getByText(
      "Learn more about how self-photo and ID check works",
    );
    expect(link.closest("a")).toHaveAttribute("target", "_blank");
  });
});
