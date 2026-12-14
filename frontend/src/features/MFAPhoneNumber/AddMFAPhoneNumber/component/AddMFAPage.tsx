import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import Loader from "../../../../components/Layout/Loading";
import { useUser } from "../../../../components/Providers/useUser";
import {
  FLOW_TYPES,
  INVALID_OTP_ERROR_CODES,
  PAGES,
  serverMapping,
} from "../../../../utils/constants";
import { useTranslation } from "react-i18next";
import { getErrorMessage } from "../../../../utils/errorUtils";
import { path } from "../../../../utils/routeHelpers";
import { otpFactors } from "../../../TransientOtp/api/otpFactors";
import OtpSelection from "../../../TransientOtp/components/OtpSelection";
import OtpVerification from "../../../TransientOtp/components/OtpVerification";
import { addMFAPhoneNumberApi } from "../api/AddMFAPhoneNumberAPI";
import AddMFAOtpVerification from "./AddMFAOtpVerification";
import AddMFAPhoneNumber from "./AddMFAPhoneNumber";
import AddSecondMFA from "./AddSecondMFA";
import { authService } from "../../../../services/authService";
import PasswordVerification from "../../../TransientOtp/components/PasswordVerification";
import StepContent from "../../../../components/Wizard/StepContent";
import { usePasswordValidation } from "../../../../hooks/usePasswordValidation";
import {
  MAP_TYPES,
  useOtpOperations,
} from "../../../../hooks/useOtpOperations";
import { useFormTracking } from "../../../../hooks/useFormTracking";
import { useWizardPageTracking } from "../../../../hooks/useWizardPageTracking";
import { GA_FORM_EVENTS } from "../../../../utils/analyticsConstants";
import { ADD_MFA_ANALYTICS } from "../../../../utils/analyticsConstants";
import { usePasskeyOperations } from "../../../../hooks/usePasskeyOperations";
import VerifyFIDO2Passkey from "../../../ManageFIDO2/components/VerifyFIDO2Passkey/VerifyFIDO2Passkey";
import { Fido2Credential } from "../../../../types/hooks";
import {
  extractOtpServerMetadata,
  mergeOtpSentResponseWithMetadata,
} from "../../../../utils/otpMetadata";
import {
  isOtpMaxAttemptsErrorCode,
  shouldDisplayOtpMaxAttempts,
} from "../../../../utils/otpErrorMapping";

interface PhoneFormData {
  phoneNumber: string;
  otp: string;
  mfaId: string;
  trxnId: string;
  expiry: string;
  created?: string;
  otpType: string;
  formattedPhoneNumber: string;
}

type WizardStep =
  | "passwordVerification"
  | "otpSelection"
  | "otpValidation"
  | "verifyFIDO2Passkey"
  | "addMFANumber"
  | "addMFAValidation"
  | "addSecondMFA";

const ADD_MFA_PAGE_BY_STEP: Record<WizardStep, string> = {
  passwordVerification: "AddPhoneNumberVerifyIdentity",
  otpSelection: "AddPhoneNumberOtpSelection",
  otpValidation: "AddPhoneNumberOtpValidation",
  verifyFIDO2Passkey: "AddPhoneNumberPasskeyVerification",
  addMFANumber: "AddPhoneNumberEnterNumber",
  addMFAValidation: "AddPhoneNumberVerifyNumber",
  addSecondMFA: "AddPhoneNumberSecondMethod",
};

const PHONE_MFA_CHANGE_RATE_LIMIT_ERROR = "phone_mfa_change_rate_limit";

export default function AddMFAPage() {
  const { language } = useParams();
  const { state } = useUser();
  const mainRef = useRef<HTMLElement>(null);

  const [userPasswordValue, setUserPasswordValue] = useState("");
  const { t } = useTranslation(["security", "otp"]);

  const [errorCode, setErrorCode] = useState("");

  const [wizardStep, setWizardStep] = useState<WizardStep>(
    "passwordVerification",
  );
  const [enrollmentLoading, setEnrollmentLoading] = useState(false);
  const [selected2FAPasskey, setSelected2FAPasskey] =
    useState<Fido2Credential | null>(null);

  const { trackEvent } = useFormTracking({
    formId: ADD_MFA_ANALYTICS.FLOW_ID,
  });

  useWizardPageTracking(wizardStep, ADD_MFA_PAGE_BY_STEP);

  const { userProfile } = state;
  const [phoneFormData, setPhoneFormData] = useState<PhoneFormData>({
    phoneNumber: "",
    otp: "",
    mfaId: "",
    trxnId: "",
    expiry: "",
    otpType: FLOW_TYPES.sms,
    formattedPhoneNumber: "",
  });

  const { id, userName } = userProfile ?? {};

  const navigate = useNavigate();
  const backToSecuritySettingsPage = path(PAGES.securitySettings, {
    language: language,
  });
  const backToManage2FAVerificationsPage = path(PAGES.manage2FAVerifications, {
    language: language,
  });

  // Use the password validation hook
  const { validatePassword, validatePasswordLoading } = usePasswordValidation(
    setErrorCode,
    async () => {
      const phoneFactorCount = userPhoneFactors?.length ?? 0;
      const passkeyCount = fido2Data.length;

      if (phoneFactorCount === 1 && passkeyCount === 0) {
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
          step: ADD_MFA_ANALYTICS.STEPS.OTP_VALIDATION,
        });
        const success = await requestOtpCode();
        if (success) {
          setWizardStep("otpValidation");
        }
      } else if (phoneFactorCount === 0 && passkeyCount === 1) {
        setSelected2FAPasskey(fido2Data[0]);
        setWizardStep("verifyFIDO2Passkey");
      } else {
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
          step: ADD_MFA_ANALYTICS.STEPS.OTP_SELECTION,
        });
        setWizardStep("otpSelection");
      }
    },
    false,
    (message) => {
      trackEvent({
        event: GA_FORM_EVENTS.FORM_STEP_END,
        step: ADD_MFA_ANALYTICS.STEPS.VERIFY_PASSWORD,
        error: message,
      });
    },
  );

  // Create tracked password validation wrapper
  const handleValidatePassword = async (password: string) => {
    trackEvent({
      event: GA_FORM_EVENTS.FORM_STEP_START,
      step: ADD_MFA_ANALYTICS.STEPS.VERIFY_PASSWORD,
      flow: ADD_MFA_ANALYTICS.FLOW_ID,
    });
    await validatePassword(password);
  };

  // Use the OTP operations hook
  const {
    userPhoneFactors,
    userSelectedMfaFactor,
    userOtpValue,
    otpSentResponse,
    phoneFactorsMap: userPhoneFactorsMap,
    handleChangeUserMfaSelection,
    handleSetUserOtpValue,
    requestOtpCode,
    setOtpSentResponse,
  } = useOtpOperations({
    userId: id,
    userName,
    setErrorCode,
    fallbackNavigationPath: backToSecuritySettingsPage,
    allowEmptyFactors: true,
    mapType: MAP_TYPES.lastFourDigits,
    mfaTrxnId: phoneFormData?.trxnId,
    otpEndpointMode: "mfa",
  });

  const { fido2Data, loading: passkeyLoading } = usePasskeyOperations({
    enabled: true,
    setErrorCode,
  });

  useEffect(() => {
    mainRef.current
      ?.querySelector<HTMLElement>('gcds-heading[tabindex="-1"]')
      ?.focus();
  }, [wizardStep, enrollmentLoading, validatePasswordLoading, passkeyLoading]);

  const [customErrorMessage, setCustomErrorMessage] = useState("");
  const [isMfaOtpMaxAttemptsReached, setIsMfaOtpMaxAttemptsReached] =
    useState(false);
  const errorMessage =
    customErrorMessage || getErrorMessage(language, errorCode);
  let errorLinks: Record<string, string> | undefined;
  if (errorCode && errorMessage) {
    if (wizardStep === "addMFANumber") {
      errorLinks = { "#mfa-phone-number": errorMessage };
    } else if (
      wizardStep === "otpValidation" ||
      wizardStep === "addMFAValidation"
    ) {
      errorLinks = { "#verificationCode": errorMessage };
    }
  }

  const resetAttempts = () => {
    setIsMfaOtpMaxAttemptsReached(false);
  };

  const goToAddPhoneEntryStep = ({
    clearErrorState = true,
  }: {
    clearErrorState?: boolean;
  } = {}) => {
    if (clearErrorState) {
      setErrorCode("");
      setCustomErrorMessage("");
    }
    setIsMfaOtpMaxAttemptsReached(false);
    trackEvent({
      event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
      step: ADD_MFA_ANALYTICS.STEPS.ENTER_PHONE,
      type: phoneFormData.otpType,
    });
    setWizardStep("addMFANumber");
  };

  const getOtpAttemptsErrorMessage = (errorData?: {
    retries?: number;
    attempts?: number;
  }) => {
    const retries = errorData?.retries;
    const attempts = errorData?.attempts;

    if (
      retries === undefined ||
      retries === null ||
      attempts === undefined ||
      attempts === null
    ) {
      return "";
    }

    const remaining = retries - attempts;
    if (remaining <= 0) {
      return t("Error.otp_max_attempts", { ns: "common" });
    }

    return t("Error.otp_invalid_attempts", {
      ns: "common",
      count: remaining,
    });
  };

  const handlePhoneForm = (field: string, value: unknown) => {
    setPhoneFormData((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const enrollMFA = async ({
    phoneNumber,
    otpType,
  }: { phoneNumber?: string; otpType?: string } = {}) => {
    setErrorCode("");

    try {
      const payload = {
        destination: phoneNumber ?? phoneFormData.phoneNumber,
        otpType:
          serverMapping[
            (otpType ?? phoneFormData.otpType) as keyof typeof serverMapping
          ],
      };

      const response = await addMFAPhoneNumberApi.enrollMFA(payload);

      const responseData = response as {
        data?: { id?: string };
        [key: string]: unknown;
      } | null;
      if (responseData && responseData.data && responseData.data.id) {
        handlePhoneForm("mfaId", responseData.data.id);
        trackEvent({
          event: GA_FORM_EVENTS.FORM_SUBMIT_COMPLETE,
          step: ADD_MFA_ANALYTICS.STEPS.ENROLL_MFA,
          type: otpType ?? phoneFormData.otpType,
        });
      }
      setErrorCode("");
      return response;
    } catch (error) {
      const err = error as { data?: { message?: string } };
      if (err && err.data && err.data.message) {
        setErrorCode(err.data.message);
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_END,
          step: ADD_MFA_ANALYTICS.STEPS.ENROLL_MFA,
          type: otpType ?? phoneFormData.otpType,
          error: err.data.message,
        });
      }
    }
  };

  const sendMFAOtp = async ({
    reSendOtpCode = false,
    mfaId,
    otpType,
    countAsMfaAddition = false,
  }: {
    reSendOtpCode?: boolean;
    mfaId?: string;
    otpType?: string;
    countAsMfaAddition?: boolean;
  } = {}): Promise<boolean> => {
    setErrorCode("");
    setCustomErrorMessage("");
    setIsMfaOtpMaxAttemptsReached(false);

    try {
      const payload = {
        id: mfaId ?? phoneFormData.mfaId,
        otpType:
          serverMapping[
            (otpType ?? phoneFormData.otpType) as keyof typeof serverMapping
          ],
        ...(countAsMfaAddition ? { countAsMfaAddition: true } : {}),
      };

      const response = await addMFAPhoneNumberApi.sendMFAOTP(payload);

      const responseData = response as {
        data?: { id?: string; expiry?: string; created?: string };
        [key: string]: unknown;
      } | null;
      if (responseData && responseData.data && responseData.data.id) {
        handlePhoneForm("trxnId", responseData.data.id);
        handlePhoneForm("expiry", responseData.data.expiry ?? "");
        handlePhoneForm("created", responseData.data.created ?? "");
        trackEvent({
          event: GA_FORM_EVENTS.FORM_SUBMIT_COMPLETE,
          step: ADD_MFA_ANALYTICS.STEPS.MFA_OTP,
          type: otpType ?? phoneFormData.otpType,
        });
        if (!reSendOtpCode) {
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
            step: ADD_MFA_ANALYTICS.STEPS.MFA_OTP,
            type: otpType ?? phoneFormData.otpType,
          });
        }
        return true;
      }
      return false;
    } catch (error) {
      const err = error as { data?: { message?: string } };
      if (err && err.data && err.data.message) {
        if (err.data.message === PHONE_MFA_CHANGE_RATE_LIMIT_ERROR) {
          setCustomErrorMessage("");
          setErrorCode(err.data.message);
          goToAddPhoneEntryStep({ clearErrorState: false });
        } else {
          setErrorCode(err.data.message);
        }
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_END,
          step: ADD_MFA_ANALYTICS.STEPS.MFA_OTP,
          type: otpType ?? phoneFormData.otpType,
          error: err.data.message,
        });
      }
      return false;
    }
  };

  const verifyMFAOtp = async () => {
    setCustomErrorMessage("");
    setIsMfaOtpMaxAttemptsReached(false);

    try {
      const payload = {
        id: phoneFormData.mfaId,
        otp: phoneFormData.otp,
        trxnId: phoneFormData.trxnId,
        otpType:
          serverMapping[phoneFormData.otpType as keyof typeof serverMapping],
      };

      const response = await addMFAPhoneNumberApi.verifyMFAOTP(payload);

      const responseData = response as {
        success?: boolean;
        [key: string]: unknown;
      } | null;
      if (responseData && responseData.success) {
        trackEvent({
          event: GA_FORM_EVENTS.FORM_SUBMIT_COMPLETE,
          step: ADD_MFA_ANALYTICS.STEPS.SUCCESS,
          type: phoneFormData.otpType,
        });
        const visibleDigits = phoneFormData.phoneNumber.slice(-4);
        if (
          visibleDigits in userPhoneFactorsMap &&
          (userPhoneFactorsMap[visibleDigits] as unknown[]).length >= 1
        ) {
          const otpType =
            phoneFormData.otpType === FLOW_TYPES.voice
              ? t("NoticeFactory.voiceCall", { ns: "otp" })
              : t("NoticeFactory.textSms", { ns: "otp" });
          navigate(backToManage2FAVerificationsPage, {
            state: {
              noticeType: "mfaAdded",
              phoneNumber: phoneFormData.formattedPhoneNumber,
              otpType: otpType,
              focusManage2FAHeading: true,
            },
          });
        } else {
          setWizardStep("addSecondMFA");
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
            step: ADD_MFA_ANALYTICS.STEPS.ADD_SECOND_MFA,
            type: phoneFormData.otpType,
          });
        }
        setErrorCode("");
        setCustomErrorMessage("");
        setIsMfaOtpMaxAttemptsReached(false);
      }
    } catch (error) {
      const err = error as {
        data?: { message?: string; retries?: number; attempts?: number };
      };
      const message = err?.data?.message ?? "";
      const retries = err?.data?.retries;
      const attempts = err?.data?.attempts;
      const attemptsMessage = getOtpAttemptsErrorMessage(err?.data);

      if (message) {
        if (message === PHONE_MFA_CHANGE_RATE_LIMIT_ERROR) {
          setCustomErrorMessage("");
          setErrorCode(message);
          goToAddPhoneEntryStep({ clearErrorState: false });
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_END,
            step: ADD_MFA_ANALYTICS.STEPS.SUCCESS,
            type: phoneFormData.otpType,
            error: message,
          });
          return;
        }

        if (
          shouldDisplayOtpMaxAttempts({
            errorCode: message,
            retries,
            attempts,
          })
        ) {
          setErrorCode("otp_max_attempts");
          setCustomErrorMessage(t("Error.otp_max_attempts", { ns: "common" }));
          setIsMfaOtpMaxAttemptsReached(true);
        } else {
          setErrorCode(message);

          if (
            retries !== undefined &&
            retries !== null &&
            attempts !== undefined &&
            attempts !== null
          ) {
            setIsMfaOtpMaxAttemptsReached(retries - attempts <= 0);
          }

          if (
            (INVALID_OTP_ERROR_CODES as readonly string[]).includes(message) &&
            attemptsMessage
          ) {
            setCustomErrorMessage(attemptsMessage);
          }
        }
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_END,
          step: ADD_MFA_ANALYTICS.STEPS.SUCCESS,
          type: phoneFormData.otpType,
          error: message,
        });
      }
    }
  };

  const validateOtpCode = async (userOtpValue: string) => {
    const userData = {
      id: userSelectedMfaFactor!.id,
      otp: userOtpValue,
      trxnId: otpSentResponse?.trxnId ?? "",
      otpType:
        serverMapping[
          userSelectedMfaFactor!.type as keyof typeof serverMapping
        ],
    };
    try {
      const verifyOtp = authService.otpVerify ?? authService.transientOtpVerify;
      const response = await verifyOtp(userData);

      if (response && response.success) {
        trackEvent({
          event: GA_FORM_EVENTS.FORM_SUBMIT_COMPLETE,
          step: ADD_MFA_ANALYTICS.STEPS.OTP_VALIDATION,
        });
        setWizardStep("addMFANumber");
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
          step: ADD_MFA_ANALYTICS.STEPS.ENTER_PHONE,
        });
        setErrorCode("");
      }
    } catch (err) {
      const error = err as {
        response?: { data?: { message?: string; retries?: number } };
      };
      const hasRetries =
        error?.response?.data?.retries !== undefined &&
        error?.response?.data?.retries !== null;
      if (hasRetries) {
        setOtpSentResponse((prev) =>
          mergeOtpSentResponseWithMetadata(prev, extractOtpServerMetadata(err)),
        );
        // Re-throw so OtpVerification can display "X retries remaining"
        throw error.response;
      }
      if (
        error &&
        error.response &&
        error.response.data &&
        error.response.data.message
      ) {
        const normalizedMessage = isOtpMaxAttemptsErrorCode(
          error.response.data.message,
        )
          ? "otp_max_attempts"
          : error.response.data.message;
        setErrorCode(normalizedMessage);
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_END,
          step: ADD_MFA_ANALYTICS.STEPS.OTP_VALIDATION,
          error: normalizedMessage,
        });
      }
    }
  };

  const extractLastFourDigits = (value: string) =>
    value.replace(/\D/g, "").slice(-4);

  const findExistingUnvalidatedMfa = async ({
    phoneNumber,
    otpType,
  }: {
    phoneNumber: string;
    otpType: string;
  }) => {
    const response = await otpFactors.getUserOtpPhoneFactors(false);
    if (!response?.success || response.data.length === 0) {
      return null;
    }

    const lastFourDigits = extractLastFourDigits(phoneNumber);

    return (
      response.data.find((factor) => {
        const factorLastFourDigits = extractLastFourDigits(
          String(factor.destination ?? ""),
        );
        return (
          factor.type === otpType && factorLastFourDigits === lastFourDigits
        );
      }) ?? null
    );
  };

  const getOrEnrollMfaId = async ({
    phoneNumber,
    otpType,
  }: {
    phoneNumber: string;
    otpType: string;
  }) => {
    const existingUnvalidatedMfa = await findExistingUnvalidatedMfa({
      phoneNumber,
      otpType,
    });

    if (existingUnvalidatedMfa) {
      handlePhoneForm("mfaId", existingUnvalidatedMfa.id);
      trackEvent({
        event: GA_FORM_EVENTS.FORM_SUBMIT_COMPLETE,
        step: ADD_MFA_ANALYTICS.STEPS.ENROLL_MFA,
        type: otpType,
      });
      return existingUnvalidatedMfa.id;
    }

    const enrollMfaResponse = await enrollMFA({
      phoneNumber,
      otpType,
    });
    const enrollData = enrollMfaResponse as
      | {
          data?: { id?: string };
        }
      | null
      | undefined;

    return enrollData?.data?.id ?? null;
  };

  const handleMFAEnrollment = async () => {
    setEnrollmentLoading(true);
    let navigateToValidation = false;
    try {
      trackEvent({
        event: GA_FORM_EVENTS.FORM_STEP_START,
        step: ADD_MFA_ANALYTICS.STEPS.ENROLL_MFA,
        flow: ADD_MFA_ANALYTICS.FLOW_ID,
        type: phoneFormData.otpType,
      });

      const mfaId = await getOrEnrollMfaId({
        phoneNumber: phoneFormData.phoneNumber,
        otpType: phoneFormData.otpType,
      });

      if (mfaId) {
        trackEvent({
          event: GA_FORM_EVENTS.FORM_SUBMIT,
          step: ADD_MFA_ANALYTICS.STEPS.MFA_OTP,
          type: phoneFormData.otpType,
        });
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_START,
          step: ADD_MFA_ANALYTICS.STEPS.MFA_OTP,
          flow: ADD_MFA_ANALYTICS.FLOW_ID,
          type: phoneFormData.otpType,
        });
        navigateToValidation = await sendMFAOtp({
          reSendOtpCode: false,
          mfaId,
          countAsMfaAddition: true,
        });
      }
    } finally {
      setEnrollmentLoading(false);
      if (navigateToValidation) {
        setWizardStep("addMFAValidation");
      }
    }
  };

  async function handleSetupAlternateMFAMethod(): Promise<boolean> {
    trackEvent({
      event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
      step: ADD_MFA_ANALYTICS.STEPS.ADD_SECOND_MFA,
    });

    const secondMFAOtpType =
      phoneFormData.otpType === FLOW_TYPES.voice
        ? FLOW_TYPES.sms
        : FLOW_TYPES.voice;
    handlePhoneForm("otpType", secondMFAOtpType);

    trackEvent({
      event: GA_FORM_EVENTS.FORM_STEP_START,
      step: ADD_MFA_ANALYTICS.STEPS.ENROLL_MFA,
      flow: ADD_MFA_ANALYTICS.FLOW_ID,
      type: secondMFAOtpType,
    });

    const mfaId = await getOrEnrollMfaId({
      phoneNumber: phoneFormData.phoneNumber,
      otpType: secondMFAOtpType,
    });

    if (mfaId) {
      trackEvent({
        event: GA_FORM_EVENTS.FORM_SUBMIT,
        step: ADD_MFA_ANALYTICS.STEPS.MFA_OTP,
        type: secondMFAOtpType,
      });
      trackEvent({
        event: GA_FORM_EVENTS.FORM_STEP_START,
        step: ADD_MFA_ANALYTICS.STEPS.MFA_OTP,
        flow: ADD_MFA_ANALYTICS.FLOW_ID,
        type: secondMFAOtpType,
      });
      return await sendMFAOtp({
        reSendOtpCode: false,
        mfaId,
        otpType: secondMFAOtpType,
        countAsMfaAddition: true,
      });
    }
    return false;
  }

  const steps: Record<WizardStep, React.ReactElement> = {
    passwordVerification: (
      <PasswordVerification
        userPasswordValue={userPasswordValue}
        setUserPasswordValue={setUserPasswordValue}
        onCancel={async () =>
          navigate(backToManage2FAVerificationsPage, {
            state: { focusManage2FAHeading: true },
          })
        }
        validatePassword={handleValidatePassword}
        setErrorCode={setErrorCode}
        errorMessage={errorMessage}
        parentPage={PAGES.addMFAPage}
        isMainLandmark={false}
      />
    ),
    otpSelection: (
      <OtpSelection
        fido2Data={fido2Data}
        userPhoneFactors={userPhoneFactors}
        onChangeUserSelectedMfaFactor={handleChangeUserMfaSelection}
        onNext={() => {
          void (async () => {
            const success = await requestOtpCode();
            if (success) {
              setWizardStep("otpValidation");
              trackEvent({
                event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
                step: ADD_MFA_ANALYTICS.STEPS.OTP_VALIDATION,
              });
            }
          })();
        }}
        onSelectFIDO2={(passkey) => {
          setSelected2FAPasskey(passkey);
          setWizardStep("verifyFIDO2Passkey");
        }}
        parentPage={PAGES.addMFAPage}
        onCancel={async () =>
          navigate(backToManage2FAVerificationsPage, {
            state: { focusManage2FAHeading: true },
          })
        }
        isMainLandmark={false}
      />
    ),
    otpValidation: (
      <OtpVerification
        userSelectedMfaFactor={userSelectedMfaFactor!}
        userOtpValue={userOtpValue}
        setUserOtpValue={handleSetUserOtpValue}
        requestOtpCode={() => {
          trackEvent({
            event: GA_FORM_EVENTS.FORM_SUBMIT,
            step: ADD_MFA_ANALYTICS.STEPS.OTP_VALIDATION,
          });
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_START,
            step: ADD_MFA_ANALYTICS.STEPS.OTP_VALIDATION,
            flow: ADD_MFA_ANALYTICS.FLOW_ID,
            type: userSelectedMfaFactor?.type,
          });
          return requestOtpCode();
        }}
        validateOtpCode={(userOtp) => {
          trackEvent({
            event: GA_FORM_EVENTS.FORM_SUBMIT,
            step: ADD_MFA_ANALYTICS.STEPS.OTP_VALIDATION,
          });
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_START,
            step: ADD_MFA_ANALYTICS.STEPS.OTP_VALIDATION,
            flow: ADD_MFA_ANALYTICS.FLOW_ID,
            type: userSelectedMfaFactor?.type,
          });
          return validateOtpCode(userOtp);
        }}
        onBack={() => {
          const prevStep =
            userPhoneFactors &&
            userPhoneFactors.length === 1 &&
            fido2Data.length === 0
              ? "passwordVerification"
              : "otpSelection";
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
            step: ADD_MFA_ANALYTICS.STEPS.OTP_SELECTION,
          });
          setWizardStep(prevStep);
        }}
        setErrorCode={setErrorCode}
        setErrorMessage={setCustomErrorMessage}
        errorMessage={errorMessage}
        otpExpiry={otpSentResponse?.expiry}
        otpCreatedAt={otpSentResponse?.created}
        onCancel={async () =>
          navigate(backToManage2FAVerificationsPage, {
            state: { focusManage2FAHeading: true },
          })
        }
        showTryAnotherWay={
          (userPhoneFactors && userPhoneFactors.length > 1) ||
          fido2Data.length > 0
        }
        isMainLandmark={false}
      />
    ),
    verifyFIDO2Passkey: (
      <VerifyFIDO2Passkey
        submitAttestationResult={true}
        assertionOptionsRequest={{ userVerification: "required" }}
        errorMessage={errorMessage}
        setErrorCode={setErrorCode}
        selectedPasskey={selected2FAPasskey}
        isMainLandmark={false}
        onCallback={() => {
          setWizardStep("addMFANumber");
        }}
        onTryAnotherWayHandler={() => {
          setSelected2FAPasskey(null);
          setWizardStep("otpSelection");
        }}
      />
    ),
    addMFANumber: (
      <AddMFAPhoneNumber
        onNext={handleMFAEnrollment}
        onCancel={async () =>
          navigate(backToManage2FAVerificationsPage, {
            state: { focusManage2FAHeading: true },
          })
        }
        onChangePhoneForm={handlePhoneForm}
        phoneFormData={phoneFormData}
        setErrorCode={setErrorCode}
        errorMessage={errorMessage}
        isMainLandmark={false}
      />
    ),
    addMFAValidation: (
      <AddMFAOtpVerification
        phoneFormData={phoneFormData}
        onChangePhoneForm={handlePhoneForm}
        errorMessage={errorMessage}
        setErrorCode={setErrorCode}
        setErrorMessage={setCustomErrorMessage}
        isMaxAttemptsReached={isMfaOtpMaxAttemptsReached}
        resetAttempts={resetAttempts}
        onNext={async () => {
          trackEvent({
            event: GA_FORM_EVENTS.FORM_SUBMIT,
            step: ADD_MFA_ANALYTICS.STEPS.MFA_OTP,
            type: phoneFormData.otpType,
          });
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_START,
            step: ADD_MFA_ANALYTICS.STEPS.MFA_OTP,
            flow: ADD_MFA_ANALYTICS.FLOW_ID,
            type: phoneFormData.otpType,
          });
          await verifyMFAOtp();
        }}
        onCancel={async () =>
          navigate(backToManage2FAVerificationsPage, {
            state: { focusManage2FAHeading: true },
          })
        }
        requestNewOtpCode={async () => {
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_START,
            step: ADD_MFA_ANALYTICS.STEPS.MFA_OTP,
            flow: ADD_MFA_ANALYTICS.FLOW_ID,
            type: phoneFormData.otpType,
          });
          return sendMFAOtp({ reSendOtpCode: true });
        }}
        onBack={async () => {
          goToAddPhoneEntryStep();
        }}
        onUseDifferentPhoneNumber={async () => {
          goToAddPhoneEntryStep();
        }}
        onSetupAlternateMFAMethod={async () => {
          setErrorCode("");
          setCustomErrorMessage("");
          setIsMfaOtpMaxAttemptsReached(false);
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_START,
            step: ADD_MFA_ANALYTICS.STEPS.ENROLL_MFA,
            flow: ADD_MFA_ANALYTICS.FLOW_ID,
            type: phoneFormData.otpType,
          });
          setEnrollmentLoading(true);
          let navigateToValidation = false;
          try {
            navigateToValidation = await handleSetupAlternateMFAMethod();
          } finally {
            setEnrollmentLoading(false);
            if (navigateToValidation) {
              setWizardStep("addMFAValidation");
            }
          }
        }}
        isMainLandmark={false}
      />
    ),
    addSecondMFA: (
      <AddSecondMFA
        phoneFormData={phoneFormData}
        onSkipForNow={async () => {
          const otpType =
            phoneFormData.otpType === FLOW_TYPES.voice
              ? t("NoticeFactory.voiceCall", { ns: "otp" })
              : t("NoticeFactory.textSms", { ns: "otp" });
          navigate(backToManage2FAVerificationsPage, {
            state: {
              noticeType: "mfaAdded",
              phoneNumber: phoneFormData.formattedPhoneNumber,
              otpType: otpType,
              focusManage2FAHeading: true,
            },
          });
        }}
        onAddSecondMFA={async () => {
          setEnrollmentLoading(true);
          let navigateToValidation = false;
          try {
            navigateToValidation = await handleSetupAlternateMFAMethod();
          } finally {
            setEnrollmentLoading(false);
            if (navigateToValidation) {
              setWizardStep("addMFAValidation");
            }
          }
        }}
      />
    ),
  };

  return enrollmentLoading || validatePasswordLoading || passkeyLoading ? (
    <Loader text={t("OtpSelection.loading")} />
  ) : (
    <main ref={mainRef}>
      <StepContent
        StepComponent={steps[wizardStep]}
        errorCode={errorCode}
        errorMessage={errorMessage}
        errorLinks={errorLinks}
        language={language}
      />
    </main>
  );
}
