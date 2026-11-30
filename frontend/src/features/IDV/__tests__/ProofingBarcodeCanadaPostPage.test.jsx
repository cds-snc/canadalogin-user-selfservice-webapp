import "@testing-library/jest-dom/vitest";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, it, expect, vi } from "vitest";
import ProofingBarcodeCanadaPostPage from "../InPerson/ProofingBarcodeCanadaPostPage";
import { UserProvider } from "../../../components/Providers/UserProvider";
import Header from "../../../components/Layout/Header";
import { PAGES } from "../../../utils/constants";

const mockNavigate = vi.fn();

vi.mock("react-router", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("../../../utils/constants", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    DEV_ONLY_FEATURE: true,
  };
});

vi.mock("../../../utils/routeHelpers", () => ({
  path: (pageId, params) => `/${params.language}/${pageId}`,
}));

vi.mock("@gcds-core/components-react", () => ({
  GcdsContainer: ({ children, ...props }) => (
    <div data-testid="gcds-container" {...props}>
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
  GcdsIcon: (props) => <span data-testid="gcds-icon" {...props} />,
  GcdsText: ({ children, ...props }) => (
    <p data-testid="gcds-text" {...props}>
      {children}
    </p>
  ),
  GcdsNotice: ({ children, noticeTitle, ...props }) => (
    <div data-testid="gcds-notice" {...props}>
      <div>{noticeTitle}</div>
      {children}
    </div>
  ),
  GcdsLink: ({ children, href, external: _external, ...props }) => (
    <a data-testid="gcds-link" href={href} {...props}>
      {children}
    </a>
  ),
  GcdsButton: ({
    children,
    onGcdsClick,
    buttonRole: _buttonRole,
    ...props
  }) => (
    <button
      data-testid="gcds-button"
      type="button"
      onClick={onGcdsClick}
      {...props}
    >
      {children}
    </button>
  ),
  GcdsDetails: ({ children, detailsTitle }) => (
    <details data-testid="gcds-details">
      <summary>{detailsTitle}</summary>
      {children}
    </details>
  ),
  GcdsHeader: ({ children }) => <header>{children}</header>,
  GcdsLangToggle: ({ onGcdsClick }) => (
    <button
      onClick={() =>
        onGcdsClick({
          detail: "/fr/idv/in-person/canada-post/idv-code",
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

const TestWrapper = ({ children, entryState = null }) => (
  <MemoryRouter
    initialEntries={[
      {
        pathname: "/en/idv/in-person/canada-post/idv-code",
        state: entryState,
      },
    ]}
  >
    <Routes>
      <Route
        path="/:language/idv/in-person/canada-post/idv-code"
        element={
          <UserProvider initial={mockUserState}>{children}</UserProvider>
        }
      />
    </Routes>
  </MemoryRouter>
);

describe("ProofingBarcodeCanadaPostPage", () => {
  beforeEach(() => {
    mockNavigate.mockReset();
  });

  it("returns to the ID details page with the existing information when Update is clicked", () => {
    const entryState = {
      document: { key: "PASSPORT" },
      idDetails: { firstName: "Jane" },
      proofOfAddress: "utility-bill",
      proofOfAddressRequired: true,
    };
    render(
      <TestWrapper entryState={entryState}>
        <ProofingBarcodeCanadaPostPage />
      </TestWrapper>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(mockNavigate).toHaveBeenCalledWith(
      `/en/${PAGES.idvCanadaPostIdDetailsPage}`,
      {
        state: {
          document: entryState.document,
          idDetails: entryState.idDetails,
          proofOfAddress: entryState.proofOfAddress,
          proofOfAddressAcknowledged: true,
        },
      },
    );
  });

  it("renders the requested heading", () => {
    render(
      <TestWrapper>
        <ProofingBarcodeCanadaPostPage />
      </TestWrapper>,
    );

    expect(
      screen.getByText("Take your CanadaLogin barcode to a Canada Post"),
    ).toBeInTheDocument();
  });

  it("renders fallback barcode and placeholder information", () => {
    render(
      <TestWrapper>
        <ProofingBarcodeCanadaPostPage />
      </TestWrapper>,
    );

    expect(
      screen.getByRole("img", { name: "Barcode for code CP387DHROGJ" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("user@example.com", { exact: false }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("--").length).toBeGreaterThan(0);
    expect(screen.getByText("Your valid and original --")).toBeInTheDocument();
  });

  it("renders values passed from previous page using location.state", () => {
    render(
      <TestWrapper
        entryState={{
          idvCode: "CP12345678",
          email: "testemail@emci.com",
          givenName: "Name",
          lastName: "Lastname",
          dateOfBirth: "January 1, 1990",
          idSelected: "passport",
          acceptableIds: ["Passport", "Driver's licence"],
          verificationExpiresAt: "2026-12-01T00:00:00.000Z",
          verificationValidityDays: 14,
          proofOfAddressRequired: true,
        }}
      >
        <ProofingBarcodeCanadaPostPage />
      </TestWrapper>,
    );

    expect(
      screen.getByRole("img", { name: "Barcode for code CP12345678" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("user@example.com", { exact: false }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/This code is valid for 14 days/),
    ).toBeInTheDocument();
    expect(screen.getByText("Name")).toBeInTheDocument();
    expect(screen.getByText("Lastname")).toBeInTheDocument();
    expect(screen.getByText("January 1, 1990")).toBeInTheDocument();
    expect(screen.getByText("Canadian Passport")).toBeInTheDocument();
    expect(
      screen.getByText("You must bring a proof of address"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Acceptable proof of address documents"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Bank or credit card statement"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Driver's licence")).not.toBeInTheDocument();
  });

  it("renders identity details with individual underline separators", () => {
    render(
      <TestWrapper
        entryState={{
          givenName: "Jane",
          lastName: "Doe",
          dateOfBirth: "January 1, 1990",
          idSelected: "passport",
        }}
      >
        <ProofingBarcodeCanadaPostPage />
      </TestWrapper>,
    );

    expect(
      screen
        .getByTestId("gcds-container")
        .querySelectorAll(".canada-post-code-detail"),
    ).toHaveLength(5);
  });

  it("preserves verification details when changing the page language", () => {
    const verificationDetails = {
      idvCode: "CP12345678",
      givenName: "Name",
      lastName: "Lastname",
      dateOfBirth: "January 1, 1990",
      idSelected: "passport",
    };

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/en/idv/in-person/canada-post/idv-code",
            state: verificationDetails,
          },
        ]}
      >
        <Header
          langHref="/fr/idv/in-person/canada-post/idv-code"
          currentLang="en"
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Change language" }));

    expect(mockNavigate).toHaveBeenCalledWith(
      "/fr/idv/in-person/canada-post/idv-code",
      { state: verificationDetails },
    );
  });

  it("renders the update, Canada Post location, print, and sign-out actions", () => {
    render(
      <TestWrapper>
        <ProofingBarcodeCanadaPostPage />
      </TestWrapper>,
    );

    expect(screen.getByText("Update")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Find a Canada Post location" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Print page" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign out" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Continue Verification" }),
    ).toBeInTheDocument();
    expect(
      screen
        .getByRole("button", { name: "Sign out" })
        .parentElement.classList.contains("canada-post-code-actions"),
    ).toBe(true);
    expect(
      screen.getByRole("button", { name: "Continue Verification" })
        .parentElement,
    ).toBe(screen.getByRole("button", { name: "Sign out" }).parentElement);
  });

  it("continues verification with the Canada Post method", () => {
    render(
      <TestWrapper entryState={{ idSelected: "passport" }}>
        <ProofingBarcodeCanadaPostPage />
      </TestWrapper>,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Continue Verification" }),
    );

    expect(mockNavigate).toHaveBeenCalledWith(
      `/en/${PAGES.idvInProgressIDVPage}`,
      { state: { verificationMethod: "canada_post", idType: "passport" } },
    );
  });
});
