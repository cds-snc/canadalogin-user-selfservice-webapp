import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import VisitCanadaPost from "../InPerson/canada-post/SelectIdPage";
import {
  getIdTypeRequiredMessage,
  getSelectOptionRequiredMessage,
} from "../InPerson/shared/validation/ErrorsDefinition";
import i18n from "../../../i18n/test";

const mockNavigate = vi.fn();
const mockFlags = vi.hoisted(() => ({ devOnlyFeature: true }));
const mockGetIdentityDocuments = vi.hoisted(() => vi.fn());
const mockRelyingPartyInfo = vi.hoisted(() => ({
  relyingPartyName: "RP Name",
}));

vi.mock("react-router", async () => {
  const actual = await vi.importActual("react-router");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useParams: () => ({ language: "en", journeyType: "start" }),
  };
});

vi.mock("../../../hooks/useRelyingPartyInfo", () => ({
  useRelyingPartyInfo: () => mockRelyingPartyInfo,
}));

vi.mock("../../../utils/constants", async () => {
  const actual = await vi.importActual("../../../utils/constants");
  return {
    ...actual,
    get DEV_ONLY_FEATURE() {
      return mockFlags.devOnlyFeature;
    },
  };
});

vi.mock("../api/identityDocumentsApi", () => ({
  identityDocumentsApi: { getIdentityDocuments: mockGetIdentityDocuments },
}));

vi.mock("@gcds-core/components-react", () => ({
  GcdsContainer: ({ children }) => <div>{children}</div>,
  GcdsGrid: ({ children }) => <div>{children}</div>,
  GcdsHeading: ({ children, tag }) => {
    const Tag = tag ?? "h2";
    return <Tag>{children}</Tag>;
  },
  GcdsText: ({ children }) => <div>{children}</div>,
  GcdsLink: ({ children, href, external, onGcdsClick }) => (
    <a
      href={href}
      data-external={external}
      onClick={(event) => onGcdsClick?.(event)}
    >
      {children}
    </a>
  ),
  GcdsNotice: ({ children, noticeTitle }) => (
    <div data-testid="notice">
      <span>{noticeTitle}</span>
      {children}
    </div>
  ),
  GcdsErrorSummary: ({ id, errorLinks }) => (
    <div id={id} data-testid="errorSummary">
      {Object.entries(errorLinks ?? {}).map(([href, message]) => (
        <a key={href} href={href}>
          {message}
        </a>
      ))}
    </div>
  ),
  GcdsRadios: ({ id, legend, hint, options, errorMessage, onGcdsChange }) => (
    <fieldset id={id}>
      <legend>{legend}</legend>
      {hint ? <span>{hint}</span> : null}
      {options.map((option) => (
        <div key={option.id}>
          <label>
            <input
              type="radio"
              name={id}
              value={option.value}
              checked={option.checked}
              onChange={(event) => onGcdsChange?.(event)}
            />
            {option.label}
          </label>
          {option.hint ? <span>{option.hint}</span> : null}
        </div>
      ))}
      {errorMessage ? (
        <div data-testid="radios-error">{errorMessage}</div>
      ) : null}
    </fieldset>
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
}));

const PASSPORT = {
  key: "PASSPORT",
  name_en: "Canadian passport",
  name_fr: "Passeport",
  hint_en: null,
  hint_fr: null,
  options: [
    {
      id: 1,
      name_en: "Canada",
      name_fr: "Canada",
      option_type: "country",
      canada_post_id: "C014",
      country_code: "CA",
      province_code: null,
      requires_proof: true,
    },
  ],
};

const HEALTH_CARD = {
  ...PASSPORT,
  key: "PROVINCIAL_HEALTH_CARD",
  name_en: "Health card",
  name_fr: "Carte de santé",
  hint_en: "Only valid for Quebec",
  hint_fr: "Valide seulement au Québec",
};

describe("VisitCanadaPost (Select your ID)", () => {
  const t = i18n.getFixedT("en", "idv");
  const renderPage = async () => {
    render(<VisitCanadaPost />);
    await screen.findByTestId("continue-button");
  };
  const selectYesToNonExpiredId = () => {
    fireEvent.click(
      screen.getByRole("radio", {
        name: t("VisitCanadaPost.yesOption"),
      }),
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockFlags.devOnlyFeature = true;
    mockRelyingPartyInfo.relyingPartyName = "RP Name";
    mockGetIdentityDocuments.mockResolvedValue([PASSPORT, HEALTH_CARD]);
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
  });

  it("renders the radios and hints returned by the API, once", async () => {
    await renderPage();

    expect(
      screen
        .getAllByRole("radio")
        .filter((radio) => radio.closest("fieldset")?.id === "select-id-radios")
        .map((radio) => radio.value),
    ).toEqual(["PASSPORT", "PROVINCIAL_HEALTH_CARD"]);
    expect(screen.getByLabelText("Canadian passport")).toBeInTheDocument();
    expect(screen.getByText("Only valid for Quebec")).toBeInTheDocument();
    expect(screen.getAllByText(/Only valid for/)).toHaveLength(1);
    expect(
      screen.getByRole("link", { name: t("CanadaPostSelectId.noIds") }),
    ).toBeInTheDocument();
    expect(mockGetIdentityDocuments).toHaveBeenCalledTimes(1);
    expect(mockGetIdentityDocuments).toHaveBeenCalledWith();
  });

  it("displays and tracks the non-expired ID yes/no question", async () => {
    await renderPage();

    expect(
      screen.getByText(t("VisitCanadaPost.nonExpiredIdTitle")),
    ).toBeInTheDocument();
    expect(
      screen.getByText(t("VisitCanadaPost.nonExpiredIdHint")),
    ).toBeInTheDocument();

    const yesRadio = screen.getByRole("radio", {
      name: t("VisitCanadaPost.yesOption"),
    });
    const noRadio = screen.getByRole("radio", {
      name: t("VisitCanadaPost.noOption"),
    });

    fireEvent.click(yesRadio);

    expect(yesRadio).toBeChecked();
    expect(noRadio).not.toBeChecked();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("navigates to the complete identity proofing page when No is selected and Continue is clicked", async () => {
    await renderPage();

    fireEvent.click(screen.getByLabelText("Canadian passport"));
    fireEvent.click(
      screen.getByRole("radio", {
        name: t("VisitCanadaPost.noOption"),
      }),
    );

    expect(mockNavigate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("continue-button"));

    expect(mockNavigate).toHaveBeenCalledWith(
      "/en/identity-verification/start/not-ready",
    );
  });

  it("renders the external learn-more link immediately after the visit steps", async () => {
    await renderPage();

    const rpName = screen.getByText("RP Name", { selector: "strong" });
    const returnToServiceInstructions = rpName.parentElement;
    expect(returnToServiceInstructions).toHaveTextContent(
      "Sign back in to RP Name once done to access the service.",
    );
    const learnMoreLink = screen.getByRole("link", {
      name: t("VisitCanadaPost.learnMoreLink"),
    });

    expect(learnMoreLink).toHaveAttribute(
      "href",
      "https://login.canada.ca/en/users/",
    );
    expect(learnMoreLink).toHaveAttribute("data-external", "true");
    expect(
      returnToServiceInstructions.compareDocumentPosition(learnMoreLink) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("uses the fallback RP name when no relying party name is available", async () => {
    mockRelyingPartyInfo.relyingPartyName = "";

    await renderPage();

    expect(
      screen.getByText("RP Name", { selector: "strong" }),
    ).toBeInTheDocument();
  });

  it("requires an ID selection before continuing", async () => {
    await renderPage();

    selectYesToNonExpiredId();
    fireEvent.click(screen.getByTestId("continue-button"));

    expect(screen.getByTestId("errorSummary")).toHaveTextContent(
      getIdTypeRequiredMessage(t),
    );
    expect(screen.getByTestId("radios-error")).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("requires an ID selection when No is selected for the non-expired ID question", async () => {
    await renderPage();

    fireEvent.click(
      screen.getByRole("radio", {
        name: t("VisitCanadaPost.noOption"),
      }),
    );
    fireEvent.click(screen.getByTestId("continue-button"));

    expect(screen.getByTestId("errorSummary")).toHaveTextContent(
      getIdTypeRequiredMessage(t),
    );
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("requires both radio group answers before continuing", async () => {
    await renderPage();

    fireEvent.click(screen.getByTestId("continue-button"));

    const errorSummary = screen.getByTestId("errorSummary");
    expect(errorSummary).toHaveTextContent(getIdTypeRequiredMessage(t));
    expect(errorSummary).toHaveTextContent(getSelectOptionRequiredMessage(t));

    const radiosErrors = screen.getAllByTestId("radios-error");
    expect(radiosErrors).toHaveLength(2);
    expect(radiosErrors[0]).toHaveTextContent(getIdTypeRequiredMessage(t));
    expect(radiosErrors[1]).toHaveTextContent(
      getSelectOptionRequiredMessage(t),
    );
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("navigates to the not-ready page when the user has none of the IDs", async () => {
    await renderPage();

    fireEvent.click(
      screen.getByRole("link", { name: t("CanadaPostSelectId.noIds") }),
    );

    expect(mockNavigate).toHaveBeenCalledWith(
      "/en/identity-verification/start/not-ready",
    );
  });

  const selectAndContinue = (label) => {
    fireEvent.click(screen.getByLabelText(label));
    selectYesToNonExpiredId();
    fireEvent.click(screen.getByTestId("continue-button"));
  };

  it("shows a loader while the documents load", async () => {
    mockGetIdentityDocuments.mockReturnValue(new Promise(() => {}));
    render(<VisitCanadaPost />);

    expect(
      await screen.findByRole("heading", { name: "Loading..." }),
    ).toBeInTheDocument();
  });

  it.each(["PASSPORT", "PERMANENT_RESIDENT_CARD", "PROVINCIAL_HEALTH_CARD"])(
    "shows proof of address for a single %s option requiring proof",
    async (key) => {
      const document = { ...PASSPORT, key, name_en: `Doc ${key}` };
      mockGetIdentityDocuments.mockResolvedValue([document]);
      await renderPage();

      selectAndContinue(`Doc ${key}`);

      expect(mockNavigate).toHaveBeenCalledWith(
        "/en/identity-verification/start/in-person/canada-post/proof-of-address",
        { state: { document } },
      );
    },
  );

  it.each([
    ["all options require proof", [true, true], "proof-of-address"],
    ["only the foreign option requires proof", [false, true], "id-details"],
    ["no options require proof", [false, false], "id-details"],
    ["a single option does not require proof", [false], "id-details"],
  ])("routes according to the API when %s", async (_, flags, nextPage) => {
    const document = {
      ...PASSPORT,
      options: flags.map((requires_proof, index) => ({
        ...PASSPORT.options[0],
        id: index + 1,
        requires_proof,
      })),
    };
    mockGetIdentityDocuments.mockResolvedValue([document]);
    await renderPage();

    selectAndContinue("Canadian passport");

    expect(mockNavigate).toHaveBeenCalledWith(
      `/en/identity-verification/start/in-person/canada-post/${nextPage}`,
      { state: { document } },
    );
  });

  it("shows an error notice when the documents request fails", async () => {
    mockGetIdentityDocuments.mockRejectedValueOnce(new Error("boom"));
    render(<VisitCanadaPost />);

    expect(
      await screen.findByText(t("CanadaPostSelectId.loadErrorTitle")),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Canadian passport")).toBeNull();
    expect(mockGetIdentityDocuments).toHaveBeenCalledTimes(1);
  });

  it("shows an error notice when the selected document has no options", async () => {
    mockGetIdentityDocuments.mockResolvedValue([{ ...PASSPORT, options: [] }]);
    await renderPage();

    selectAndContinue("Canadian passport");

    expect(
      screen.getByText(t("CanadaPostSelectId.loadErrorTitle")),
    ).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("navigates to prove identity in-person when choosing a different method", async () => {
    await renderPage();

    fireEvent.click(screen.getByTestId("back-button"));

    expect(mockNavigate).toHaveBeenCalledWith(
      "/en/identity-verification/start/in-person",
    );
  });
});
