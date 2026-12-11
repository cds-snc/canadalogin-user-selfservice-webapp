import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useParams, useNavigate } from "react-router";
import { useUser } from "../../../components/Providers/useUser";
import Loader from "../../../components/Layout/Loading";

import Password from "./Password";
import PasswordChangedConfirmation from "./PasswordChangedConfirmation";

import { PAGES, OIDC_REDIRECT } from "../../../utils/constants";
import { userProfileDispatch } from "../../../utils/userProfileDispatch";
import { getErrorMessage } from "../../../utils/errorUtils";
import { authService } from "../../../services/authService";

import { useTranslation } from "react-i18next";
import { path } from "../../../utils/routeHelpers";
import { isOtpMaxAttemptsErrorCode } from "../../../utils/otpErrorMapping";
import OtpSelection from "../../TransientOtp/components/OtpSelection";
import OtpVerification from "../../TransientOtp/components/OtpVerification";
import { passwordUpdate } from "../api/passwordUpdate";
import PasswordVerification from "../../TransientOtp/components/PasswordVerification";
import StepContent from "../../../components/Wizard/StepContent";
import { usePasswordValidation } from "../../../hooks/usePasswordValidation";
import { useOtpOperations } from "../../../hooks/useOtpOperations";
import { useFormTracking } from "../../../hooks/useFormTracking";
import { useWizardPageTracking } from "../../../hooks/useWizardPageTracking";
import { GA_FORM_EVENTS } from "../../../utils/analyticsConstants";
import { CHANGE_PASSWORD_ANALYTICS } from "../../../utils/analyticsConstants";
import type { AuthServiceError } from "../../../types/services";
import type { PasswordUpdateTransactionData } from "../api/passwordUpdate";

const defaultPasswordUpdateStep = "passwordVerification";
const PASSWORD_OTP_SEND_RATE_LIMIT_MESSAGE_ID = "CSIAM0038E";
const PASSWORD_OTP_SEND_RATE_LIMIT_ERROR_CODE = "otp_send_rate_limit_15";

type PasswordUpdateStep =
  | "passwordVerification"
  | "otpSelection"
  | "otpValidation"
  | "passwordChange"
  | "passwordChangedConfirmation";

const PASSWORD_CHANGE_PAGE_BY_STEP: Record<PasswordUpdateStep, string> = {
  passwordVerification: "PasswordChangeVerifyIdentity",
  otpSelection: "PasswordChangeOtpSelection",
  otpValidation: "PasswordChangeOtpValidation",
  passwordChange: "PasswordChangeEnterNewPassword",
  passwordChangedConfirmation: "PasswordChangeSuccess",
};

function getApiErrorMessage(error: unknown): string | undefined {
  if (!error || typeof error !== "object") {
    return undefined;
  }

  const authError = error as AuthServiceError;
  return (
    authError.data?.messageId ??
    authError.response?.data?.messageId ??
    authError.data?.message ??
    authError.response?.data?.message
  );
}

function normalizePasswordUpdateTransaction(
  data: PasswordUpdateTransactionData,
): PasswordUpdateTransactionData {
  return {
    ...data,
    expiry: data.expiry ?? data.expiryTime ?? null,
    created: data.created ?? data.creationTime ?? null,
  };
}

export default function ChangePasswordIndex() {
  const { language } = useParams<{ language: string }>();
  const { state, dispatch } = useUser();
  const { setLoading } = userProfileDispatch(dispatch);
  const [otpSentResponse, setOtpSentResponse] =
    useState<PasswordUpdateTransactionData | null>(null);
  const [errorCode, setErrorCode] = useState("");
  const [customErrorMessage, setCustomErrorMessage] = useState("");
  const [passwordUpdateStep, setPasswordUpdateStep] =
    useState<PasswordUpdateStep>(defaultPasswordUpdateStep);
  const baseErrorMessage = getErrorMessage(language, errorCode);
  const errorMessage = customErrorMessage || baseErrorMessage;

  const [userPasswordValue, setUserPasswordValue] = useState("");
  const { t } = useTranslation(["security", "layout"]);

  // Initialize form tracking
  const { trackEvent } = useFormTracking({
    formId: CHANGE_PASSWORD_ANALYTICS.FLOW_ID,
  });

  useWizardPageTracking(passwordUpdateStep, PASSWORD_CHANGE_PAGE_BY_STEP);

  const { userProfile } = state;
  const { id, userName } = userProfile ?? {};
  const navigate = useNavigate();
  const mainRef = useRef<HTMLElement>(null);
  const backToSecuritySettingsPage = path(PAGES.securitySettings, {
    language,
  });
  const loginSearchParams = new URLSearchParams();
  loginSearchParams.set("returnToPage", backToSecuritySettingsPage);
  if (language === "en" || language === "fr") {
    loginSearchParams.set("lang", language);
  }
  const loginWithSecuritySettingsReturn = `${OIDC_REDIRECT.login}?${loginSearchParams.toString()}`;

  // Use the password validation hook
  const { validatePassword, validatePasswordLoading } = usePasswordValidation(
    setErrorCode,
    async () => {
      // If there are no enrolled MFA factors, stay on password step.
      if (!userPhoneFactors || userPhoneFactors.length === 0) {
        return;
      }
      if (userPhoneFactors.length === 1) {
        const success = await requestOtpCode();
        if (success) {
          setPasswordUpdateStep("otpValidation");
        }
      } else {
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
          step: CHANGE_PASSWORD_ANALYTICS.STEPS.OTP_SELECTION,
        });
        setPasswordUpdateStep("otpSelection");
      }
    },
    false,
    (message) => {
      trackEvent({
        event: GA_FORM_EVENTS.FORM_STEP_END,
        step: CHANGE_PASSWORD_ANALYTICS.STEPS.VERIFY_PASSWORD,
        error: message,
      });
    },
  );

  // Create password validation wrapper
  const handleValidatePassword = async (password: string) => {
    trackEvent({
      event: GA_FORM_EVENTS.FORM_STEP_START,
      step: CHANGE_PASSWORD_ANALYTICS.STEPS.VERIFY_PASSWORD,
      flow: CHANGE_PASSWORD_ANALYTICS.FLOW_ID,
    });
    await validatePassword(password);
  };

  // Use the OTP operations hook
  const {
    userPhoneFactors,
    userSelectedMfaFactor,
    userSelectedMfaFactorRef,
    userOtpValue,
    otpLoading: localLoading,
    handleChangeUserMfaSelection,
    handleSetUserOtpValue,
    setOtpLoading: setLocalLoading,
  } = useOtpOperations({
    userId: id,
    userName,
    setErrorCode,
    includeEmailFactors: true,
  });

  useEffect(() => {
    mainRef.current
      ?.querySelector<HTMLElement>('gcds-heading[tabindex="-1"]')
      ?.focus();
  }, [passwordUpdateStep, localLoading, validatePasswordLoading]);

  // Custom requestOtpCode for password change flow using passwordUpdate API
  const requestOtpCode = async (): Promise<boolean> => {
    try {
      const response = await passwordUpdate.firstStep(
        userName,
        userSelectedMfaFactorRef.current,
      );

      if (response?.success && response.data) {
        setOtpSentResponse(normalizePasswordUpdateTransaction(response.data));
        trackEvent({
          event: GA_FORM_EVENTS.FORM_SUBMIT_COMPLETE,
          step: CHANGE_PASSWORD_ANALYTICS.STEPS.OTP_VALIDATION,
        });
        setErrorCode("");
        return true;
      }
      return false;
    } catch (err) {
      const message = getApiErrorMessage(err);
      if (message) {
        const normalizedMessage =
          message === PASSWORD_OTP_SEND_RATE_LIMIT_MESSAGE_ID
            ? PASSWORD_OTP_SEND_RATE_LIMIT_ERROR_CODE
            : isOtpMaxAttemptsErrorCode(message)
              ? "otp_max_attempts"
              : message;
        setErrorCode(normalizedMessage);
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_END,
          step: CHANGE_PASSWORD_ANALYTICS.STEPS.OTP_VALIDATION,
          error: normalizedMessage,
        });
      }
      return false;
    }
  };

  // Custom validateOtpCode for password change flow using passwordUpdate API
  const validateOtpCode = async (userOtp: string) => {
    if (!otpSentResponse?.trxId) {
      return;
    }

    setLocalLoading(true);

    try {
      const response = await passwordUpdate.secondStep(
        userOtp,
        otpSentResponse.trxId,
      );

      if (response?.success) {
        trackEvent({
          event: GA_FORM_EVENTS.FORM_SUBMIT_COMPLETE,
          step: CHANGE_PASSWORD_ANALYTICS.STEPS.OTP_VALIDATION,
        });
        setPasswordUpdateStep("passwordChange");
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
          step: CHANGE_PASSWORD_ANALYTICS.STEPS.CHANGE_PASSWORD,
        });
      }
      setErrorCode("");
    } catch (err) {
      const message = getApiErrorMessage(err);
      const errObj = err as { data?: { retries?: number } };
      const hasRetries =
        errObj?.data?.retries !== undefined && errObj?.data?.retries !== null;
      if (hasRetries) {
        // Re-throw so OtpVerification can display "X retries remaining"
        throw err;
      }
      if (message) {
        setErrorCode(message);
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_END,
          step: CHANGE_PASSWORD_ANALYTICS.STEPS.OTP_VALIDATION,
          error: message,
        });
      }
    } finally {
      setLocalLoading(false);
    }
  };

  const logout = async () => {
    setLoading(true, t("TopNavBar.signingOut", { ns: "layout" }));

    try {
      const response = await authService.logout(backToSecuritySettingsPage);

      const redirectUrl = response?.data?.redirect_url || null;

      if (redirectUrl) {
        trackEvent({
          event: GA_FORM_EVENTS.FORM_SUBMIT_COMPLETE,
          step: CHANGE_PASSWORD_ANALYTICS.STEPS.LOGOUT,
        });
        return;
      } else {
        trackEvent({
          event: GA_FORM_EVENTS.FORM_SUBMIT_COMPLETE,
          step: CHANGE_PASSWORD_ANALYTICS.STEPS.LOGOUT,
        });
        window.location.href = loginWithSecuritySettingsReturn;
      }
    } catch (error) {
      console.error("Logout failed:", error);
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      trackEvent({
        event: GA_FORM_EVENTS.FORM_STEP_END,
        step: CHANGE_PASSWORD_ANALYTICS.STEPS.LOGOUT,
        error: errorMessage,
      });
      setLoading(true, t("TopNavBar.signOutFailed", { ns: "layout" }));
      setTimeout(() => {
        window.location.href = loginWithSecuritySettingsReturn;
      }, 2000);
    }
  };

  const steps = {
    passwordVerification: (
      <PasswordVerification
        userPasswordValue={userPasswordValue}
        setUserPasswordValue={setUserPasswordValue}
        onCancel={() =>
          navigate(backToSecuritySettingsPage, {
            state: { focusSecuritySettingsHeading: true },
          })
        }
        validatePassword={handleValidatePassword}
        setErrorCode={setErrorCode}
        errorMessage={errorMessage}
        parentPage={PAGES.password}
        isMainLandmark={false}
      />
    ),
    otpSelection: (
      <OtpSelection
        userPhoneFactors={userPhoneFactors}
        onChangeUserSelectedMfaFactor={handleChangeUserMfaSelection}
        onNext={() => {
          void (async () => {
            const success = await requestOtpCode();
            if (success) {
              setPasswordUpdateStep("otpValidation");
              trackEvent({
                event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
                step: CHANGE_PASSWORD_ANALYTICS.STEPS.OTP_VALIDATION,
              });
            }
          })();
        }}
        onCancel={() =>
          navigate(backToSecuritySettingsPage, {
            state: { focusSecuritySettingsHeading: true },
          })
        }
        parentPage={PAGES.password}
        isMainLandmark={false}
      />
    ),
    otpValidation: userSelectedMfaFactor ? (
      <OtpVerification
        userSelectedMfaFactor={userSelectedMfaFactor}
        userOtpValue={userOtpValue}
        setUserOtpValue={handleSetUserOtpValue}
        requestOtpCode={() => {
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_START,
            step: CHANGE_PASSWORD_ANALYTICS.STEPS.OTP_VALIDATION,
            flow: CHANGE_PASSWORD_ANALYTICS.FLOW_ID,
            type: userSelectedMfaFactor.type,
          });
          return requestOtpCode();
        }}
        validateOtpCode={(userOtp) => {
          trackEvent({
            event: GA_FORM_EVENTS.FORM_SUBMIT,
            step: CHANGE_PASSWORD_ANALYTICS.STEPS.OTP_VALIDATION,
          });
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_START,
            step: CHANGE_PASSWORD_ANALYTICS.STEPS.OTP_VALIDATION,
            flow: CHANGE_PASSWORD_ANALYTICS.FLOW_ID,
            type: userSelectedMfaFactor.type,
          });
          return validateOtpCode(userOtp);
        }}
        onBack={() => {
          const hasPhoneFactors = userPhoneFactors.length > 0;
          const prevStep = hasPhoneFactors
            ? "otpSelection"
            : "passwordVerification";
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
            step: CHANGE_PASSWORD_ANALYTICS.STEPS.OTP_SELECTION,
          });
          setPasswordUpdateStep(prevStep);
        }}
        setErrorCode={setErrorCode}
        setErrorMessage={setCustomErrorMessage}
        errorMessage={errorMessage}
        otpExpiry={otpSentResponse?.expiry}
        otpCreatedAt={otpSentResponse?.created ?? otpSentResponse?.creationTime}
        onCancel={() =>
          navigate(backToSecuritySettingsPage, {
            state: { focusSecuritySettingsHeading: true },
          })
        }
        showTryAnotherWay={userPhoneFactors.length > 1}
        isMainLandmark={false}
      />
    ) : null,
    passwordChange: otpSentResponse ? (
      <Password
        setErrorCode={setErrorCode}
        errorMessage={errorMessage}
        setLocalLoading={setLocalLoading}
        otpSentResponse={otpSentResponse}
        userOtpValue={userOtpValue}
        isMainLandmark={false}
        onNext={() => {
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
            step: CHANGE_PASSWORD_ANALYTICS.STEPS.SUCCESS,
          });
          setPasswordUpdateStep("passwordChangedConfirmation");
        }}
      />
    ) : null,
    passwordChangedConfirmation: (
      <PasswordChangedConfirmation
        onNext={() => {
          trackEvent({
            event: GA_FORM_EVENTS.FORM_SUBMIT,
            step: CHANGE_PASSWORD_ANALYTICS.STEPS.LOGOUT,
          });
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_START,
            step: CHANGE_PASSWORD_ANALYTICS.STEPS.LOGOUT,
            flow: CHANGE_PASSWORD_ANALYTICS.FLOW_ID,
          });
          logout();
        }}
      />
    ),
  };

  const stepComponent = steps[passwordUpdateStep] as ReactNode;

  return localLoading || validatePasswordLoading ? (
    <Loader text={t("OtpSelection.loading")} />
  ) : (
    <main ref={mainRef}>
      <StepContent
        StepComponent={stepComponent}
        errorCode={errorCode}
        errorMessage={errorMessage}
        language={language}
      />
    </main>
  );
}
