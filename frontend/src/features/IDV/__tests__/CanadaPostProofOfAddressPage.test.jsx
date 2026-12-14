import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CanadaPostProofOfAddressPage from "../InPerson/canada-post/ProofOfAddressPage";

const mockNavigate = vi.fn();
const mockGetProofOfResidence = vi.hoisted(() => vi.fn());
const CREDENTIALS = [
  { id: 1, code: "R000", name_en: "Delivery Notice Card/Final Notice Card" },
  { id: 2, code: "R001", name_en: "Major credit card statement" },
];

vi.mock("../api/identityDocumentsApi", () => ({
  identityDocumentsApi: {
    getProofOfResidenceCredentials: mockGetProofOfResidence,
  },
}));
const renderPage = async () => {
  render(<CanadaPostProofOfAddressPage />);
  await screen.findByRole("option", { name: CREDENTIALS[0].name_en });
};
const mockLocation = {
  state: {
    document: { key: "PERMANENT_RESIDENT_CARD", options: [] },
    formData: { firstName: "Jane", lastName: "Doe" },
  },
};

vi.mock("react-router", async () => {
  const actual = await vi.importActual("react-router");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useLocation: () => mockLocation,
    useParams: () => ({ language: "en", journeyType: "start" }),
  };
});

vi.mock("@gcds-core/components-react", () => ({
  GcdsContainer: ({ children }) => <div>{children}</div>,
  GcdsGrid: ({ children }) => <div>{children}</div>,
  GcdsHeading: ({ children, tag, ...props }) => {
    const Tag = tag ?? "h2";
    return <Tag {...props}>{children}</Tag>;
  },
  GcdsText: ({ children, ...props }) => <div {...props}>{children}</div>,
  GcdsSelect: ({
    selectId,
    label,
    hint,
    value,
    defaultValue,
    children,
    errorMessage,
    disabled,
    onGcdsChange,
  }) => (
    <div>
      <label htmlFor={selectId}>{label}</label>
      {hint ? <span>{hint}</span> : null}
      <select
        id={selectId}
        data-testid={selectId}
        value={value}
        disabled={disabled}
        onChange={(event) => onGcdsChange?.(event)}
      >
        <option value="">{defaultValue}</option>
        {children}
      </select>
      {errorMessage ? <span>{errorMessage}</span> : null}
    </div>
  ),
  GcdsButton: ({ children, buttonRole, disabled, onGcdsClick }) => (
    <button
      data-testid={
        buttonRole === "secondary" ? "back-button" : "continue-button"
      }
      disabled={disabled}
      onClick={(event) => onGcdsClick?.(event)}
    >
      {children}
    </button>
  ),
  GcdsNotice: ({ children, noticeRole, noticeTitle }) => (
    <div role="status" data-role={noticeRole}>
      {noticeTitle && <strong>{noticeTitle}</strong>}
      {children}
    </div>
  ),
}));

describe("CanadaPostProofOfAddressPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetProofOfResidence.mockResolvedValue(CREDENTIALS);
    mockLocation.state = {
      document: { key: "PERMANENT_RESIDENT_CARD", options: [] },
      formData: { firstName: "Jane", lastName: "Doe" },
    };
  });

  it("shows a loader until the credentials load", async () => {
    mockGetProofOfResidence.mockReturnValue(new Promise(() => {}));
    render(<CanadaPostProofOfAddressPage />);

    expect(
      await screen.findByRole("heading", { name: "Loading..." }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("proof-of-address-select")).toBeNull();
  });

  it("renders the proof-of-address selector and its options", async () => {
    await renderPage();

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "You must bring a proof of address",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Since the ID you selected does not have an address on it, you will need to bring one of the documents listed below:",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Select your proof of address (required)"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("The document must reflect your current address"),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("option")).toHaveLength(4);
    expect(
      screen.getByRole("option", { name: "Major credit card statement" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "I don’t have any of these" }),
    ).toBeInTheDocument();
  });

  it("requires a proof-of-address option before continuing", async () => {
    await renderPage();

    fireEvent.click(screen.getByTestId("continue-button"));

    expect(
      screen.getByText("Select an option to continue."),
    ).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("blocks continuation when credentials fail to load", async () => {
    mockGetProofOfResidence.mockRejectedValueOnce(new Error("boom"));
    render(<CanadaPostProofOfAddressPage />);

    expect(
      await screen.findByText("We couldn't load the details for this ID"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("proof-of-address-select")).toBeDisabled();
    expect(
      screen.queryByRole("option", { name: "I don’t have any of these" }),
    ).toBeNull();
    expect(screen.getByTestId("continue-button")).toBeDisabled();
    expect(screen.getByTestId("back-button")).toBeInTheDocument();
    expect(mockGetProofOfResidence).toHaveBeenCalledTimes(1);
  });

  it("continues to ID details with the selected proof and acknowledgement", async () => {
    await renderPage();

    fireEvent.change(screen.getByTestId("proof-of-address-select"), {
      target: { value: "R001" },
    });
    fireEvent.click(screen.getByTestId("continue-button"));

    expect(mockNavigate).toHaveBeenCalledWith(
      "/en/identity-verification/start/in-person/canada-post/id-details",
      {
        state: {
          document: mockLocation.state.document,
          formData: mockLocation.state.formData,
          proofOfAddressAcknowledged: true,
          proofOfAddress: "R001",
        },
      },
    );
  });

  it("goes back to the previous screen", async () => {
    await renderPage();

    fireEvent.click(screen.getByTestId("back-button"));

    expect(mockNavigate).toHaveBeenCalledWith(-1);
  });
});
