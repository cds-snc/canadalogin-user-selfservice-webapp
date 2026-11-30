import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CanadaPostIdDetailsPage from "../InPerson/CanadaPostIdDetailsPage";
import { getPostalCodeRequiredOrInvalidMessage } from "../InPerson/validation/ErrorsDefinition";
import i18n from "../../../i18n/test";

const mockNavigate = vi.fn();
const mockFlags = vi.hoisted(() => ({ devOnlyFeature: true }));
const mockSendInPersonVerificationCode = vi.hoisted(() => vi.fn());

vi.mock("react-router", async () => {
  const actual = await vi.importActual("react-router");
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock("../../../utils/constants", async () => {
  const actual = await vi.importActual("../../../utils/constants");
  return {
    ...actual,
    get DEV_ONLY_FEATURE() {
      return mockFlags.devOnlyFeature;
    },
  };
});

vi.mock("../helpers/useGcdsSelectWidth", () => ({ default: vi.fn() }));

vi.mock("../api/inPersonIdentityVerificationApi", () => ({
  inPersonIdentityVerificationApi: {
    sendInPersonVerificationCode: mockSendInPersonVerificationCode,
  },
}));

vi.mock("@gcds-core/components-react", () => {
  const withError = (element, errorMessage) => (
    <>
      {element}
      {errorMessage ? <div>{errorMessage}</div> : null}
    </>
  );

  return {
    GcdsContainer: ({ children }) => <div>{children}</div>,
    GcdsGrid: ({ children }) => <div>{children}</div>,
    GcdsText: ({ children }) => <p>{children}</p>,
    GcdsHeading: ({ children, tag }) => {
      const Tag = tag ?? "h2";
      return <Tag>{children}</Tag>;
    },
    GcdsErrorSummary: ({ id, errorLinks }) => (
      <div id={id} data-testid="errorSummary">
        {Object.entries(errorLinks ?? {}).map(([href, message]) => (
          <a key={href} href={href}>
            {message}
          </a>
        ))}
      </div>
    ),
    GcdsInput: ({ inputId, label, value, errorMessage, onGcdsChange }) =>
      withError(
        <input
          aria-label={label}
          data-testid={inputId}
          value={value}
          onChange={(event) => onGcdsChange?.(event)}
        />,
        errorMessage,
      ),
    GcdsDateInput: ({ name, legend, value, errorMessage, onGcdsChange }) =>
      withError(
        <input
          aria-label={legend}
          data-testid={name}
          value={value}
          onChange={(event) => onGcdsChange?.(event)}
        />,
        errorMessage,
      ),
    GcdsSelect: ({
      selectId,
      label,
      value,
      children,
      errorMessage,
      onGcdsChange,
    }) =>
      withError(
        <select
          aria-label={label}
          data-testid={selectId}
          value={value}
          onChange={(event) => onGcdsChange?.(event)}
        >
          <option value="">-</option>
          {children}
        </select>,
        errorMessage,
      ),
    GcdsButton: ({ children, buttonRole, onGcdsClick }) => (
      <button
        data-testid={
          buttonRole === "secondary" ? "back-button" : "continue-button"
        }
        onClick={(event) => onGcdsClick?.(event)}
      >
        {children}
      </button>
    ),
  };
});

const option = (id, nameEn, overrides = {}) => ({
  id,
  name_en: nameEn,
  name_fr: nameEn,
  option_type: "country",
  canada_post_id: null,
  country_code: null,
  province_code: null,
  requires_proof: false,
  ...overrides,
});

const PASSPORT = {
  key: "PASSPORT",
  name_en: "Passport",
  name_fr: "Passeport",
  options: [
    option(1, "Canada", { country_code: "CA", requires_proof: true }),
    option(2, "France", { country_code: "FR", requires_proof: true }),
  ],
};

const DRIVERS_LICENCE = {
  key: "DRIVERS_LICENCE",
  name_en: "Driver's licence",
  name_fr: "Permis de conduire",
  options: [
    option(10, "Ontario", { option_type: "province", province_code: "ON" }),
    option(11, "Quebec", { option_type: "province", province_code: "QC" }),
  ],
};

const HEALTH_CARD = {
  key: "PROVINCIAL_HEALTH_CARD",
  name_en: "Health card",
  name_fr: "Carte santé",
  options: [
    option(20, "Quebec", {
      option_type: "province",
      province_code: "QC",
      requires_proof: true,
    }),
  ],
};

const PR_CARD = {
  key: "PERMANENT_RESIDENT_CARD",
  name_en: "PR card",
  name_fr: "Carte RP",
  options: [
    option(30, "Canada", {
      option_type: "value",
      country_code: "CA",
      requires_proof: true,
    }),
  ],
};

const renderPage = (document, state = {}) =>
  render(
    <MemoryRouter
      initialEntries={[
        {
          pathname:
            "/en/identity-verification/start/in-person/canada-post/id-details",
          state: document ? { document, ...state } : null,
        },
      ]}
    >
      <Routes>
        <Route
          path="/:language/identity-verification/:journeyType/in-person/canada-post/id-details"
          element={<CanadaPostIdDetailsPage />}
        />
        <Route
          path="/:language/identity-verification/:journeyType/in-person/canada-post"
          element={<div>select id page</div>}
        />
      </Routes>
    </MemoryRouter>,
  );

const change = (testId, value) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value } });

const fillCommonFields = () => {
  change("first-name-input", "Jane");
  change("last-name-input", "Doe");
  change("date-of-birth-input", "1990-05-15");
  change("address-input", "123 Main St");
  change("city-town-input", "Ottawa");
  change("postal-code-input", "K1A 0B1");
};

describe("CanadaPostIdDetailsPage", () => {
  const t = i18n.getFixedT("en", "idv");

  beforeEach(() => {
    vi.clearAllMocks();
    mockFlags.devOnlyFeature = true;
    mockSendInPersonVerificationCode.mockResolvedValue({
      success: true,
      message: "Verification code created",
      data: {
        verificationCode: "CP12345678",
        verificationExpiresAt: "2026-08-12T20:58:26.760127+00:00",
        verificationValidityDays: 30,
      },
    });
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
  });

  it("renders nothing when DEV_ONLY_FEATURE is false", () => {
    mockFlags.devOnlyFeature = false;

    const { container } = renderPage(PASSPORT);

    expect(container).toBeEmptyDOMElement();
  });

  it("redirects to the Select your ID page without a selected document", () => {
    renderPage(null);

    expect(screen.getByText("select id page")).toBeInTheDocument();
  });

  it("renders the passport form with a hidden country and a static province", () => {
    renderPage(PASSPORT);

    expect(
      screen.getByRole("heading", {
        name: "Enter your Canadian passport details",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText("What country issued the passport?"),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("select-country")).not.toBeInTheDocument();
    expect(screen.getByTestId("select-province")).toBeInTheDocument();
    expect(screen.getByTestId("postal-code-input")).toBeInTheDocument();
  });

  it("renders the driver's licence form with the shared province selector", () => {
    renderPage(DRIVERS_LICENCE);

    expect(
      screen.getByRole("heading", {
        name: "Enter your Driver's Licence details",
      }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Province/ Territory")).toHaveAttribute(
      "data-testid",
      "select-province",
    );
    expect(
      screen.queryByTestId("select-document-option"),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Ontario" })).toHaveValue("ON");
    expect(screen.getByRole("option", { name: "Alberta" })).toHaveValue("AB");
    expect(screen.queryByTestId("select-country")).not.toBeInTheDocument();
  });

  it("preselects a single province issuer without displaying an option selector", () => {
    renderPage(HEALTH_CARD);

    expect(
      screen.getByRole("heading", { name: "Enter your Health card details" }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("select-country")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("select-document-option"),
    ).not.toBeInTheDocument();
    fillCommonFields();
    change("select-province", "QC");

    fireEvent.click(screen.getByTestId("continue-button"));

    expect(mockNavigate).toHaveBeenCalledWith(
      "/en/identity-verification/start/in-person/canada-post/proof-of-address",
      {
        state: {
          document: HEALTH_CARD,
          formData: {
            documentOptionId: "20",
            country: "CA",
            province: "QC",
            firstName: "Jane",
            lastName: "Doe",
            dateOfBirth: "1990-05-15",
            address: "123 Main St",
            cityTown: "Ottawa",
            postalCode: "K1A 0B1",
          },
          proofOfAddress: undefined,
        },
      },
    );
    expect(mockSendInPersonVerificationCode).not.toHaveBeenCalled();
  });

  it("renders the default form with a static province for non-province documents", () => {
    renderPage(PR_CARD);

    expect(
      screen.queryByTestId("select-document-option"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("select-province")).toBeInTheDocument();
    expect(screen.queryByTestId("select-country")).not.toBeInTheDocument();
  });

  it("shows validation errors when continuing with an empty form", () => {
    renderPage(PASSPORT);

    fireEvent.click(screen.getByTestId("continue-button"));

    const summary = screen.getByTestId("errorSummary");
    expect(summary).toHaveTextContent(getPostalCodeRequiredOrInvalidMessage(t));
    expect(screen.getByTestId("select-province")).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("navigates to the proof of address page when the option requires proof", () => {
    renderPage(PASSPORT);
    fillCommonFields();
    change("select-province", "ON");

    fireEvent.click(screen.getByTestId("continue-button"));

    expect(screen.queryByTestId("errorSummary")).not.toBeInTheDocument();
    expect(mockNavigate).toHaveBeenCalledWith(
      "/en/identity-verification/start/in-person/canada-post/proof-of-address",
      {
        state: {
          document: PASSPORT,
          formData: {
            documentOptionId: "1",
            country: "CA",
            province: "ON",
            firstName: "Jane",
            lastName: "Doe",
            dateOfBirth: "1990-05-15",
            address: "123 Main St",
            cityTown: "Ottawa",
            postalCode: "K1A 0B1",
          },
        },
      },
    );
    expect(mockSendInPersonVerificationCode).not.toHaveBeenCalled();
  });

  it("requires proof of address for the Secure Certificate of Indian Status when the API requires it", () => {
    const indianStatusCard = { ...PR_CARD, key: "INDIAN_STATUS_CARD" };
    renderPage(indianStatusCard);
    fillCommonFields();
    change("select-province", "ON");

    fireEvent.click(screen.getByTestId("continue-button"));

    expect(mockNavigate).toHaveBeenCalledWith(
      "/en/identity-verification/start/in-person/canada-post/proof-of-address",
      {
        state: {
          document: indianStatusCard,
          formData: {
            documentOptionId: "30",
            country: "CA",
            province: "ON",
            firstName: "Jane",
            lastName: "Doe",
            dateOfBirth: "1990-05-15",
            address: "123 Main St",
            cityTown: "Ottawa",
            postalCode: "K1A 0B1",
          },
        },
      },
    );
    expect(mockSendInPersonVerificationCode).not.toHaveBeenCalled();
  });

  it("creates a case and navigates to the barcode when proof of address is not required", async () => {
    renderPage(DRIVERS_LICENCE, {
      formData: { documentOptionId: "10" },
    });
    fillCommonFields();
    change("select-province", "ON");

    fireEvent.click(screen.getByTestId("continue-button"));

    expect(screen.queryByTestId("errorSummary")).not.toBeInTheDocument();
    await waitFor(() => {
      expect(mockSendInPersonVerificationCode).toHaveBeenCalledWith({
        verificationProvider: "canada_post",
        applicant: {
          firstName: "Jane",
          lastName: "Doe",
          dateOfBirth: "1990-05-15",
          address: {
            streetAddress: "123 Main St",
            locality: "Ottawa",
            region: "ON",
            postalCode: "K1A 0B1",
            country: "CA",
          },
          idType: "driverLicence",
        },
      });
      expect(mockNavigate).toHaveBeenCalledWith(
        "/en/identity-verification/start/in-person/canada-post/idv-code",
        {
          state: {
            idvCode: "CP12345678",
            givenName: "Jane",
            lastName: "Doe",
            dateOfBirth: "May 15, 1990",
            idSelected: "driverLicence",
            verificationExpiresAt: "2026-08-12T20:58:26.760127+00:00",
            verificationValidityDays: 30,
            proofOfAddressRequired: false,
            verificationMethod: "canada_post",
            document: DRIVERS_LICENCE,
            idDetails: {
              documentOptionId: "10",
              country: "CA",
              province: "ON",
              firstName: "Jane",
              lastName: "Doe",
              dateOfBirth: "1990-05-15",
              address: "123 Main St",
              cityTown: "Ottawa",
              postalCode: "K1A 0B1",
            },
            proofOfAddress: undefined,
          },
        },
      );
    });
  });

  it("creates a case and navigates to the barcode after proof of address is acknowledged", async () => {
    renderPage(PR_CARD, { proofOfAddressAcknowledged: true });
    fillCommonFields();
    change("select-province", "ON");

    fireEvent.click(screen.getByTestId("continue-button"));

    expect(screen.queryByTestId("errorSummary")).not.toBeInTheDocument();
    await waitFor(() => {
      expect(mockSendInPersonVerificationCode).toHaveBeenCalledWith(
        expect.objectContaining({
          verificationProvider: "canada_post",
          applicant: expect.objectContaining({
            firstName: "Jane",
            lastName: "Doe",
            idType: "canadianPRCard",
          }),
        }),
      );
      expect(mockNavigate).toHaveBeenCalledWith(
        "/en/identity-verification/start/in-person/canada-post/idv-code",
        expect.objectContaining({
          state: expect.objectContaining({
            idvCode: "CP12345678",
            givenName: "Jane",
            lastName: "Doe",
            dateOfBirth: "May 15, 1990",
            idSelected: "canadianPRCard",
          }),
        }),
      );
    });
  });

  it("does not navigate when case creation fails", async () => {
    mockSendInPersonVerificationCode.mockResolvedValue({
      success: false,
      message: "Could not create case",
    });
    renderPage(DRIVERS_LICENCE, {
      formData: { documentOptionId: "10" },
    });
    fillCommonFields();
    change("select-province", "ON");

    fireEvent.click(screen.getByTestId("continue-button"));

    await waitFor(() =>
      expect(mockSendInPersonVerificationCode).toHaveBeenCalled(),
    );
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("checks a foreign licence option separately from domestic licences", () => {
    renderPage(
      {
        ...DRIVERS_LICENCE,
        options: [
          ...DRIVERS_LICENCE.options,
          option(12, "Foreign licence", { requires_proof: true }),
        ],
      },
      { formData: { documentOptionId: "12" } },
    );
    fillCommonFields();
    change("select-province", "ON");

    fireEvent.click(screen.getByTestId("continue-button"));

    expect(screen.queryByTestId("errorSummary")).not.toBeInTheDocument();
    expect(mockNavigate).toHaveBeenCalledWith(
      "/en/identity-verification/start/in-person/canada-post/proof-of-address",
      {
        state: {
          document: {
            ...DRIVERS_LICENCE,
            options: [
              ...DRIVERS_LICENCE.options,
              option(12, "Foreign licence", { requires_proof: true }),
            ],
          },
          formData: {
            documentOptionId: "12",
            country: "CA",
            province: "ON",
            firstName: "Jane",
            lastName: "Doe",
            dateOfBirth: "1990-05-15",
            address: "123 Main St",
            cityTown: "Ottawa",
            postalCode: "K1A 0B1",
          },
        },
      },
    );
  });

  it("restores form values provided in navigation state", () => {
    const formData = {
      documentOptionId: "2",
      country: "CA",
      province: "ON",
      firstName: "Jane",
      lastName: "Doe",
      dateOfBirth: "1990-05-15",
      address: "123 Main St",
      cityTown: "Ottawa",
      postalCode: "K1A 0B1",
    };

    renderPage(PASSPORT, { formData });

    expect(
      screen.queryByTestId("id-expiry-date-input"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("select-document-option"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("select-province")).toHaveValue(
      formData.province,
    );
    expect(screen.getByTestId("first-name-input")).toHaveValue(
      formData.firstName,
    );
    expect(screen.getByTestId("last-name-input")).toHaveValue(
      formData.lastName,
    );
    expect(screen.getByTestId("date-of-birth-input")).toHaveValue(
      formData.dateOfBirth,
    );
    expect(screen.getByTestId("address-input")).toHaveValue(formData.address);
    expect(screen.getByTestId("city-town-input")).toHaveValue(
      formData.cityTown,
    );
    expect(screen.getByTestId("postal-code-input")).toHaveValue(
      formData.postalCode,
    );
  });

  it("goes back to the previous page", () => {
    renderPage(PASSPORT);

    fireEvent.click(screen.getByTestId("back-button"));

    expect(mockNavigate).toHaveBeenCalledWith(-1);
  });
});
