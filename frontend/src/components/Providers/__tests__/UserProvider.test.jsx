import "@testing-library/jest-dom/vitest";
import { StrictMode } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UserProvider } from "../UserProvider";
import { useUser } from "../useUser";
import { authService } from "../../../services/authService";
import { identityVerificationApi } from "../../../features/IDV/api/identityVerificationApi";

vi.mock("@react-nano/use-event-source", () => ({
  useEventSource: () => [null],
  useEventSourceListener: vi.fn(),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key) => key }),
}));
vi.mock("../../Layout/Loading", () => ({
  default: () => <div>Loading</div>,
}));
vi.mock("../../Layout/SessionTimeoutModal", () => ({
  default: () => null,
}));
vi.mock("../../../services/authService", () => ({
  authService: {
    get_my_user_profile: vi.fn(),
    get_rp_info: vi.fn(),
  },
}));
vi.mock("../../../features/IDV/api/identityVerificationApi", () => ({
  identityVerificationApi: { getClaims: vi.fn() },
}));

function Consumer() {
  const { state, refreshIdentityVerificationClaims } = useUser();
  const navigate = useNavigate();
  return (
    <div>
      <span>{state.userProfile?.userName}</span>
      <span>{state.identityVerificationClaims?.status ?? "no claims"}</span>
      <span>
        {state.isLoadingIdentityVerificationClaims
          ? "claims loading"
          : "claims ready"}
      </span>
      <span>{state.relyingPartyInfo?.linkName}</span>
      <button onClick={() => void refreshIdentityVerificationClaims()}>
        Refresh claims
      </button>
      <button onClick={() => navigate("/en")}>Dashboard</button>
      <button onClick={() => navigate("/en/profile")}>Profile</button>
    </div>
  );
}

function renderProvider(initialPath = "/") {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <UserProvider>
        <Consumer />
      </UserProvider>
    </MemoryRouter>,
  );
}

describe("UserProvider claims loading", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    authService.get_rp_info.mockResolvedValue({
      data: { id: "rp", linkName: "Service" },
    });
  });

  it("loads claims after the profile without blocking the rest of the app", async () => {
    let resolveProfile;
    let resolveClaims;
    authService.get_my_user_profile.mockReturnValue(
      new Promise((resolve) => {
        resolveProfile = resolve;
      }),
    );
    identityVerificationApi.getClaims.mockReturnValue(
      new Promise((resolve) => {
        resolveClaims = resolve;
      }),
    );

    renderProvider();
    expect(screen.getByText("Loading")).toBeInTheDocument();
    expect(identityVerificationApi.getClaims).not.toHaveBeenCalled();

    await act(async () => {
      resolveProfile({
        data: { id: "user", userName: "Jane", active: true },
        features: { idv: true },
      });
    });
    expect(identityVerificationApi.getClaims).toHaveBeenCalledOnce();
    expect(await screen.findByText("Jane")).toBeInTheDocument();
    expect(screen.getByText("claims loading")).toBeInTheDocument();

    await act(async () => {
      resolveClaims({ status: "verified", case_id: "case-123" });
    });
    expect(screen.getByText("Jane")).toBeInTheDocument();
    expect(screen.getByText("verified")).toBeInTheDocument();
    expect(screen.getByText("claims ready")).toBeInTheDocument();
    expect(screen.getByText("Service")).toBeInTheDocument();
  });

  it("does not duplicate the startup claims request on the profile in Strict Mode", async () => {
    authService.get_my_user_profile.mockResolvedValue({
      data: { id: "user", userName: "Jane", active: true },
      features: { idv: true },
    });
    identityVerificationApi.getClaims.mockResolvedValue({
      status: "pending",
      case_id: "case-123",
    });

    render(
      <StrictMode>
        <MemoryRouter initialEntries={["/en/profile"]}>
          <UserProvider>
            <Consumer />
          </UserProvider>
        </MemoryRouter>
      </StrictMode>,
    );

    await screen.findByText("pending");
    expect(identityVerificationApi.getClaims).toHaveBeenCalledOnce();
  });

  it("does not fetch claims when IDV is disabled or profile retrieval fails", async () => {
    authService.get_my_user_profile.mockResolvedValueOnce({
      data: { id: "user", userName: "Jane", active: true },
      features: { idv: false },
    });
    const { unmount } = renderProvider();
    await screen.findByText("Jane");
    expect(identityVerificationApi.getClaims).not.toHaveBeenCalled();
    unmount();

    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    authService.get_my_user_profile.mockRejectedValueOnce(new Error("offline"));
    renderProvider();
    await screen.findByText("no claims");
    expect(identityVerificationApi.getClaims).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it("logs claims errors without preventing profile and relying party loading", async () => {
    const error = new Error("claims unavailable");
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    authService.get_my_user_profile.mockResolvedValue({
      data: { id: "user", userName: "Jane", active: true },
      features: { idv: true },
    });
    identityVerificationApi.getClaims.mockRejectedValue(error);

    renderProvider();
    await waitFor(() => {
      expect(screen.getByText("Jane")).toBeInTheDocument();
      expect(screen.getByText("Service")).toBeInTheDocument();
      expect(screen.getByText("no claims")).toBeInTheDocument();
    });
    expect(logError).toHaveBeenCalledWith(
      "Unable to fetch identity verification claims:",
      error,
    );
    logError.mockRestore();
  });

  it("keeps newer claims when an earlier request finishes later", async () => {
    let resolveInitialClaims;
    authService.get_my_user_profile.mockResolvedValue({
      data: { id: "user", userName: "Jane", active: true },
      features: { idv: true },
    });
    identityVerificationApi.getClaims
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveInitialClaims = resolve;
        }),
      )
      .mockResolvedValueOnce({ status: "verified", case_id: "new" });

    renderProvider();
    await screen.findByText("Jane");
    await act(async () => {
      screen.getByRole("button", { name: "Refresh claims" }).click();
    });
    expect(screen.getByText("verified")).toBeInTheDocument();

    await act(async () => {
      resolveInitialClaims({ status: "pending", case_id: "old" });
    });
    expect(screen.getByText("verified")).toBeInTheDocument();
    expect(screen.getByText("claims ready")).toBeInTheDocument();
  });

  it("refreshes claims explicitly, not on focus or profile return", async () => {
    authService.get_my_user_profile.mockResolvedValue({
      data: { id: "user", userName: "Jane", active: true },
      features: { idv: true },
    });
    identityVerificationApi.getClaims
      .mockResolvedValueOnce({ status: "pending", case_id: "old" })
      .mockResolvedValueOnce({ status: "verified", case_id: "new" });

    renderProvider("/en/profile");
    await screen.findByText("pending");
    expect(identityVerificationApi.getClaims).toHaveBeenCalledOnce();

    fireEvent.focus(window);
    fireEvent.click(screen.getByRole("button", { name: "Dashboard" }));
    fireEvent.click(screen.getByRole("button", { name: "Profile" }));
    expect(identityVerificationApi.getClaims).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Refresh claims" }));
    expect(await screen.findByText("verified")).toBeInTheDocument();
    expect(identityVerificationApi.getClaims).toHaveBeenCalledTimes(2);
  });

  it("keeps the last successful claims when an explicit refresh fails", async () => {
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    authService.get_my_user_profile.mockResolvedValue({
      data: { id: "user", userName: "Jane", active: true },
      features: { idv: true },
    });
    identityVerificationApi.getClaims
      .mockResolvedValueOnce({ status: "verified", case_id: "case-123" })
      .mockRejectedValueOnce(new Error("claims unavailable"));

    renderProvider("/en/profile");
    await screen.findByText("verified");
    fireEvent.click(screen.getByRole("button", { name: "Refresh claims" }));

    await waitFor(() => expect(logError).toHaveBeenCalledOnce());
    expect(screen.getByText("verified")).toBeInTheDocument();
    expect(screen.getByText("claims ready")).toBeInTheDocument();
    logError.mockRestore();
  });
});
