import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useNavigate, useParams } from "react-router";

import { useUser } from "../../../components/Providers/useUser";
import { useTranslation } from "react-i18next";
import {
  FLOW_TYPES,
  INVALID_OTP_ERROR_CODES,
  PAGES,
} from "../../../utils/constants";
import { path } from "../../../utils/routeHelpers";
import { authService } from "../../../services/authService";
import { userProfileDispatch } from "../../../utils/userProfileDispatch";
import { useFormTracking } from "../../../hooks/useFormTracking";
import { useWizardPageTracking } from "../../../hooks/useWizardPageTracking";
import { GA_FORM_EVENTS } from "../../../utils/analyticsConstants";
import { CONTACT_PHONE_ANALYTICS } from "../../../utils/analyticsConstants";
import StepContent from "../../../components/Wizard/StepContent";
import Loader from "../../../components/Layout/Loading";
import EnterPhoneNumber from "./EnterPhoneNumber";
import OtpVerification from "./OtpVerification";
import ConfirmUpdate from "./ConfirmUpdate";
import SuccessfullyUpdated from "./SuccessfullyUpdated";
import type {
  ContactPhoneFormData,
  ContactPhoneOtpType,
  ContactPhoneTransactionData,
  ContactPhoneWizardStep,
} from "../../../types/contactPhoneNumber";
import type {
  AuthServiceError,
  AuthServiceResponse,
} from "../../../types/services";
import type { UserProfile } from "../../../types/user";
import {
  extractOtpServerMetadata,
  hasOtpServerMetadata,
} from "../../../utils/otpMetadata";
import { shouldDisplayOtpMaxAttempts } from "../../../utils/otpErrorMapping";

type UpdatePhoneTransport = "sms" | "voice";

const serverMapping: Record<ContactPhoneOtpType, UpdatePhoneTransport> = {
  [FLOW_TYPES.sms]: "sms",
  [FLOW_TYPES.voice]: "voice",
};

const initialPhoneFormData: ContactPhoneFormData = {
  phoneNumber: "",
  otp: "",
  trxnId: "",
  expiry: "",
  otpType: FLOW_TYPES.sms,
  formattedPhoneNumber: "",
};

function getApiErrorMessage(error: unknown): string | undefined {
  if (!error || typeof error !== "object") {
    return undefined;
  }

  const authError = error as AuthServiceError;
  return authError.data?.message ?? authError.response?.data?.message;
}

const CONTACT_PHONE_PAGE_BY_STEP: Record<ContactPhoneWizardStep, string> = {
  enterPhone: "EditContactPhoneNumberPage",
  verifyOtp: "PhoneChangeVerifyOtp",
  confirmUpdate: "PhoneChangeConfirmUpdate",
  success: "PhoneChangeSuccess",
};

const PHONE_MFA_CHANGE_RATE_LIMIT_ERROR = "phone_mfa_change_rate_limit";

export default function EditContactPhoneNumberPage() {
  const { language = "en" } = useParams<{ language: string }>();
  const { state, dispatch } = useUser();
  const navigate = useNavigate();
  const mainRef = useRef<HTMLElement>(null);

  const [wizardStep, setWizardStep] =
    useState<ContactPhoneWizardStep>("enterPhone");
  const [errorCode, setErrorCode] = useState("");
  const [localLoading, setLocalLoading] = useState(false);
  const [customErrorMessage, setCustomErrorMessage] = useState("");
  const [isPhoneOtpMaxAttemptsReached, setIsPhoneOtpMaxAttemptsReached] =
    useState(false);
  const [phoneOtpVerificationProofId, setPhoneOtpVerificationProofId] =
    useState("");
  const phoneOtpVerificationProofIdRef = useRef("");
  const [phoneFormData, setPhoneFormData] =
    useState<ContactPhoneFormData>(initialPhoneFormData);

  // Initialize form tracking
  const { trackEvent } = useFormTracking({
    formId: CONTACT_PHONE_ANALYTICS.FLOW_ID,
  });

  useWizardPageTracking(wizardStep, CONTACT_PHONE_PAGE_BY_STEP);

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      mainRef.current
        ?.querySelector<HTMLElement>('gcds-heading[tabindex="-1"]')
        ?.focus();
    });

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [wizardStep, localLoading]);

  const { t } = useTranslation(["security", "common"]);

  const { updateProfileSuccess } = userProfileDispatch(dispatch);
  const backToProfile = path(PAGES.ProfileHome, { language });
  const { userProfile } = state;
  const { id } = userProfile ?? {};

  const handlePhoneFormChange = <TField extends keyof ContactPhoneFormData>(
    field: TField,
    value: ContactPhoneFormData[TField],
  ) => {
    setPhoneFormData((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const sendOtp = async ({
    reSendOtpCode = false,
    otpType,
  }: {
    reSendOtpCode?: boolean;
    otpType?: ContactPhoneOtpType;
  } = {}): Promise<boolean> => {
    try {
      if (!reSendOtpCode) {
        setLocalLoading(true);
      }

      phoneOtpVerificationProofIdRef.current = "";
      setPhoneOtpVerificationProofId("");
      setCustomErrorMessage("");
      setIsPhoneOtpMaxAttemptsReached(false);
      setErrorCode("");

      const result = await authService.transientOtpSend({
        destination: phoneFormData.phoneNumber,
        user_id: id,
        otpType: serverMapping[otpType ?? phoneFormData.otpType],
        ...(reSendOtpCode ? {} : { countAsContactPhoneUpdate: true }),
      });
      const response =
        result as AuthServiceResponse<ContactPhoneTransactionData>;

      if (response?.data?.trxnId) {
        handlePhoneFormChange("trxnId", response.data.trxnId);
        handlePhoneFormChange("expiry", response.data.expiry ?? "");
        handlePhoneFormChange("created", response.data.created ?? "");
        trackEvent({
          event: GA_FORM_EVENTS.FORM_SUBMIT_COMPLETE,
          step: CONTACT_PHONE_ANALYTICS.STEPS.VERIFY_OTP,
          type: otpType ?? phoneFormData.otpType,
        });
        if (!reSendOtpCode) {
          setWizardStep("verifyOtp");
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
            step: CONTACT_PHONE_ANALYTICS.STEPS.VERIFY_OTP,
            type: otpType ?? phoneFormData.otpType,
          });
        }

        return true;
      }

      return false;
    } catch (error) {
      const metadata = extractOtpServerMetadata(error);
      if (hasOtpServerMetadata(metadata)) {
        setPhoneFormData((prev) => ({
          ...prev,
          trxnId: metadata.trxnId ?? prev.trxnId,
          created: metadata.created ?? prev.created,
          expiry: metadata.expiry ?? prev.expiry,
        }));
      }

      const message = getApiErrorMessage(error);
      if (message) {
        if (message === PHONE_MFA_CHANGE_RATE_LIMIT_ERROR) {
          setCustomErrorMessage("");
          setErrorCode(message);
          handleBackToEnterPhone({ clearErrorState: false });
        } else {
          setErrorCode(message);
        }
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_END,
          step: CONTACT_PHONE_ANALYTICS.STEPS.ENTER_PHONE,
          type: otpType ?? phoneFormData.otpType,
          error: message,
        });
      }

      return false;
    } finally {
      setLocalLoading(false);
    }
  };

  const syncPhoneOtpErrorStateFromApi = (error: unknown): string => {
    const authError = error as AuthServiceError & {
      data?: {
        message?: string;
        retries?: number;
        attempts?: number;
        trxnId?: string;
        created?: string;
        expiry?: string;
      };
      response?: {
        data?: {
          message?: string;
          retries?: number;
          attempts?: number;
          trxnId?: string;
          created?: string;
          expiry?: string;
        };
      };
    };

    const payload = authError.data ?? authError.response?.data;
    const metadata = extractOtpServerMetadata(error);

    if (hasOtpServerMetadata(metadata)) {
      setPhoneFormData((prev) => ({
        ...prev,
        trxnId: metadata.trxnId ?? prev.trxnId,
        created: metadata.created ?? prev.created,
        expiry: metadata.expiry ?? prev.expiry,
      }));
    }

    setIsPhoneOtpMaxAttemptsReached(false);
    setCustomErrorMessage("");

    const retries = payload?.retries;
    const attempts = payload?.attempts;
    const payloadMessage = payload?.message;

    if (
      shouldDisplayOtpMaxAttempts({
        errorCode: payloadMessage,
        retries,
        attempts,
      })
    ) {
      setIsPhoneOtpMaxAttemptsReached(true);
      setCustomErrorMessage(t("Error.otp_max_attempts", { ns: "common" }));
      setErrorCode("otp_max_attempts");
      return "otp_max_attempts";
    }

    if (
      retries !== undefined &&
      retries !== null &&
      attempts !== undefined &&
      attempts !== null
    ) {
      const remaining = retries - attempts;
      const isMaxAttemptsReached = remaining <= 0;
      setIsPhoneOtpMaxAttemptsReached(isMaxAttemptsReached);
      setCustomErrorMessage(
        isMaxAttemptsReached
          ? t("Error.otp_max_attempts", { ns: "common" })
          : t("Error.otp_invalid_attempts", {
              ns: "common",
              count: remaining,
            }),
      );
    }

    const message = getApiErrorMessage(error) || "PHONE_UPDATE_FAILED";
    setErrorCode(message);
    return message;
  };

  const verifyOtp = async () => {
    trackEvent({
      event: GA_FORM_EVENTS.FORM_STEP_START,
      step: CONTACT_PHONE_ANALYTICS.STEPS.VERIFY_OTP,
    });

    if (!phoneFormData.otp.trim() || !phoneFormData.trxnId) {
      setErrorCode("invalidCode");
      trackEvent({
        event: GA_FORM_EVENTS.FORM_STEP_END,
        step: CONTACT_PHONE_ANALYTICS.STEPS.VERIFY_OTP,
        error: "invalidCode",
      });
      return;
    }

    try {
      setLocalLoading(true);
      setErrorCode("");
      setCustomErrorMessage("");
      setIsPhoneOtpMaxAttemptsReached(false);

      const result = await authService.verify_phone_otp_for_update(
        phoneFormData.otp.trim(),
        phoneFormData.trxnId,
        serverMapping[phoneFormData.otpType],
      );
      const response = result as AuthServiceResponse<{
        verificationProofId?: string;
      }>;

      const verificationProofId = response?.data?.verificationProofId ?? "";

      if (response?.success && verificationProofId) {
        phoneOtpVerificationProofIdRef.current = verificationProofId;
        setPhoneOtpVerificationProofId(verificationProofId);
        setWizardStep("confirmUpdate");
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
          step: CONTACT_PHONE_ANALYTICS.STEPS.CONFIRM_UPDATE,
        });
      } else {
        setErrorCode("PHONE_UPDATE_FAILED");
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_END,
          step: CONTACT_PHONE_ANALYTICS.STEPS.VERIFY_OTP,
          error: "PHONE_UPDATE_FAILED",
        });
      }
    } catch (error) {
      const message = syncPhoneOtpErrorStateFromApi(error);
      if (message === PHONE_MFA_CHANGE_RATE_LIMIT_ERROR) {
        handleBackToEnterPhone({ clearErrorState: false });
      }
      trackEvent({
        event: GA_FORM_EVENTS.FORM_STEP_END,
        step: CONTACT_PHONE_ANALYTICS.STEPS.VERIFY_OTP,
        error: message,
      });
    } finally {
      setLocalLoading(false);
    }
  };

  const updateProfile = async () => {
    try {
      setLocalLoading(true);
      setErrorCode("");

      const verificationProofId =
        phoneOtpVerificationProofIdRef.current || phoneOtpVerificationProofId;
      if (!verificationProofId) {
        setErrorCode("otp_expired");
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_END,
          step: CONTACT_PHONE_ANALYTICS.STEPS.CONFIRM_UPDATE,
          error: "otp_expired",
        });
        return;
      }

      const result =
        await authService.update_phone_with_otp(verificationProofId);
      const response = result as AuthServiceResponse<UserProfile>;

      if (response?.success && response.data) {
        phoneOtpVerificationProofIdRef.current = "";
        setPhoneOtpVerificationProofId("");
        setErrorCode("");
        setCustomErrorMessage("");
        setIsPhoneOtpMaxAttemptsReached(false);
        updateProfileSuccess(response.data);
        trackEvent({
          event: GA_FORM_EVENTS.FORM_SUBMIT_COMPLETE,
          step: CONTACT_PHONE_ANALYTICS.STEPS.SUCCESS,
        });
        setWizardStep("success");
      } else {
        setErrorCode("PHONE_UPDATE_FAILED");
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_END,
          step: CONTACT_PHONE_ANALYTICS.STEPS.CONFIRM_UPDATE,
          error: "PHONE_UPDATE_FAILED",
        });
      }
    } catch (error) {
      const authError = error as AuthServiceError;
      const payloadMessage =
        authError.data?.message ?? authError.response?.data?.message;
      const message = syncPhoneOtpErrorStateFromApi(error);

      if (message === PHONE_MFA_CHANGE_RATE_LIMIT_ERROR) {
        phoneOtpVerificationProofIdRef.current = "";
        setPhoneOtpVerificationProofId("");
        handleBackToEnterPhone({ clearErrorState: false });
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_END,
          step: CONTACT_PHONE_ANALYTICS.STEPS.CONFIRM_UPDATE,
          error: message,
        });
        return;
      }

      trackEvent({
        event: GA_FORM_EVENTS.FORM_STEP_END,
        step: CONTACT_PHONE_ANALYTICS.STEPS.CONFIRM_UPDATE,
        error: message,
      });

      if (message === "phone_mfa_change_rate_limit") {
        phoneOtpVerificationProofIdRef.current = "";
        setPhoneOtpVerificationProofId("");
        setWizardStep("enterPhone");
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
          step: CONTACT_PHONE_ANALYTICS.STEPS.ENTER_PHONE,
          error: message,
        });
      } else if (
        message === "otp_expired" ||
        message === "otp_max_attempts" ||
        message === "invalidCode" ||
        (payloadMessage != null &&
          INVALID_OTP_ERROR_CODES.includes(
            payloadMessage as (typeof INVALID_OTP_ERROR_CODES)[number],
          ))
      ) {
        phoneOtpVerificationProofIdRef.current = "";
        setPhoneOtpVerificationProofId("");
        setWizardStep("verifyOtp");
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
          step: CONTACT_PHONE_ANALYTICS.STEPS.VERIFY_OTP,
          error: message,
        });
      }
    } finally {
      setLocalLoading(false);
    }
  };

  const handleBackToProfile = () => {
    navigate(backToProfile, { state: { focusPageHeading: true } });
  };

  const handleSignOut = async (event?: Event) => {
    event?.preventDefault();
    setLocalLoading(true);

    try {
      const response = await authService.logout();
      const redirectUrl =
        (response as { data?: { redirect_url?: string } })?.data
          ?.redirect_url ?? null;

      if (!redirectUrl) {
        window.location.href = "/";
      }
    } catch (error) {
      console.error("Logout failed:", error);
      setLocalLoading(true);
      setTimeout(() => {
        window.location.href = "/";
      }, 2000);
    }
  };

  const handleBackToEnterPhone = ({
    clearErrorState = true,
  }: {
    clearErrorState?: boolean;
  } = {}) => {
    phoneOtpVerificationProofIdRef.current = "";
    setPhoneOtpVerificationProofId("");
    setIsPhoneOtpMaxAttemptsReached(false);
    if (clearErrorState) {
      setCustomErrorMessage("");
      setErrorCode("");
    }
    trackEvent({
      event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
      step: CONTACT_PHONE_ANALYTICS.STEPS.ENTER_PHONE,
    });
    setWizardStep("enterPhone");
    navigate(`/${language}/profile/update-contact-phone`, { replace: true });
  };

  let translatedErrorMessage = errorCode
    ? t(`Error.${errorCode}`, { ns: "common", defaultValue: "" })
    : "";
  if (errorCode && translatedErrorMessage === "") {
    translatedErrorMessage = errorCode;
  }
  const errorMessage = customErrorMessage || translatedErrorMessage;
  const errorLinks =
    wizardStep === "enterPhone" && errorCode && errorMessage
      ? { "#cp-phone-number": errorMessage }
      : undefined;

  const resetOtpAttemptState = () => {
    setIsPhoneOtpMaxAttemptsReached(false);
  };

  const steps: Record<ContactPhoneWizardStep, ReactNode> = {
    enterPhone: (
      <EnterPhoneNumber
        isMainLandmark={false}
        userProfile={userProfile}
        phoneFormData={phoneFormData}
        onChangePhoneForm={handlePhoneFormChange}
        errorMessage={errorMessage}
        onNext={async () => {
          trackEvent({
            event: GA_FORM_EVENTS.FORM_SUBMIT,
            step: CONTACT_PHONE_ANALYTICS.STEPS.ENTER_PHONE,
          });
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_START,
            step: CONTACT_PHONE_ANALYTICS.STEPS.ENTER_PHONE,
          });
          await sendOtp({ reSendOtpCode: false });
        }}
        onCancel={handleBackToProfile}
        setErrorCode={setErrorCode}
      />
    ),
    verifyOtp: (
      <OtpVerification
        isMainLandmark={false}
        userProfile={userProfile}
        phoneFormData={phoneFormData}
        onChangePhoneForm={handlePhoneFormChange}
        errorMessage={errorMessage}
        onNext={verifyOtp}
        onCancel={handleBackToProfile}
        onBack={() => {
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
            step: CONTACT_PHONE_ANALYTICS.STEPS.ENTER_PHONE,
          });
          handleBackToEnterPhone();
        }}
        requestNewOtpCode={(otpType) => {
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_START,
            step: CONTACT_PHONE_ANALYTICS.STEPS.VERIFY_OTP,
            type: otpType,
          });
          return sendOtp({ reSendOtpCode: true, otpType });
        }}
        isMaxAttemptsReached={isPhoneOtpMaxAttemptsReached}
        resetAttempts={resetOtpAttemptState}
        setErrorCode={setErrorCode}
        setErrorMessage={setCustomErrorMessage}
      />
    ),
    confirmUpdate: (
      <ConfirmUpdate
        isMainLandmark={false}
        userProfile={userProfile}
        phoneFormData={phoneFormData}
        onChangePhoneForm={handlePhoneFormChange}
        onNext={() => {
          trackEvent({
            event: GA_FORM_EVENTS.FORM_SUBMIT,
            step: CONTACT_PHONE_ANALYTICS.STEPS.CONFIRM_UPDATE,
          });
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_START,
            step: CONTACT_PHONE_ANALYTICS.STEPS.CONFIRM_UPDATE,
          });
          return updateProfile();
        }}
        onCancel={handleBackToProfile}
        errorMessage={errorMessage}
        setErrorCode={setErrorCode}
        localLoading={localLoading}
      />
    ),
    success: (
      <SuccessfullyUpdated
        isMainLandmark={false}
        phoneFormData={phoneFormData}
        onNext={handleBackToProfile}
        onCancel={handleSignOut}
      />
    ),
  };

  return (
    <main ref={mainRef}>
      {localLoading ? (
        <Loader text={t("OtpSelection.loading")} />
      ) : (
        <StepContent
          StepComponent={steps[wizardStep]}
          errorCode={wizardStep === "success" ? "" : errorCode}
          errorMessage={wizardStep === "success" ? "" : errorMessage}
          errorLinks={errorLinks}
          language={language}
        />
      )}
    </main>
  );
}
