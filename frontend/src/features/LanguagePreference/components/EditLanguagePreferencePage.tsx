import { useState, useEffect } from "react";
import type { ReactNode } from "react";
import { useNavigate, useLocation, useParams } from "react-router";

import { useUser } from "../../../components/Providers/useUser";
import { convertLanguageToLanguageCode } from "../../../utils/functions";
import { useTranslation } from "react-i18next";
import { PAGES } from "../../../utils/constants";
import { path } from "../../../utils/routeHelpers";
import { authService } from "../../../services/authService";
import { userProfileDispatch } from "../../../utils/userProfileDispatch";
import { useFormTracking } from "../../../hooks/useFormTracking";
import { useWizardPageTracking } from "../../../hooks/useWizardPageTracking";
import { GA_FORM_EVENTS } from "../../../utils/analyticsConstants";
import { LANGUAGE_PREFERENCE_ANALYTICS } from "../../../utils/analyticsConstants";
import StepContent from "../../../components/Wizard/StepContent";
import Loader from "../../../components/Layout/Loading";
import ConfirmUpdate from "./ConfirmUpdate";
import EditLanguagePreferences from "./EditLanguagePreferences";
import SuccessfullyUpdated from "./SuccessfullyUpdated";
import type {
  LanguagePreferenceFormData,
  LanguagePreferenceWizardStep,
} from "../../../types/languagePreference";
import type {
  AuthServiceError,
  AuthServiceResponse,
} from "../../../types/services";
import type { UserProfile } from "../../../types/user";

function getApiErrorMessage(error: unknown): string | undefined {
  if (!error || typeof error !== "object") {
    return undefined;
  }

  const authError = error as AuthServiceError;
  return authError.data?.message ?? authError.response?.data?.message;
}

const LANGUAGE_PAGE_BY_STEP: Record<LanguagePreferenceWizardStep, string> = {
  editLanguage: PAGES.editLanguagePreferences,
  confirmUpdate: PAGES.confirmLanguageUpdate,
  success: PAGES.successfullyUpdatedLanguage,
};

export default function EditLanguagePreferencePage() {
  const { language = "en" } = useParams<{ language: string }>();
  const routeLanguage: LanguagePreferenceFormData["languageCode"] =
    language === "fr" ? "fr" : "en";
  const { state, dispatch } = useUser();
  const navigate = useNavigate();
  const location = useLocation();
  const initialStep: LanguagePreferenceWizardStep =
    (location.state as { step?: LanguagePreferenceWizardStep } | null)?.step ??
    "editLanguage";

  const [wizardStep, setWizardStep] =
    useState<LanguagePreferenceWizardStep>(initialStep);
  const [errorCode, setErrorCode] = useState("");
  const [localLoading, setLocalLoading] = useState(false);
  const [languageFormData, setLanguageFormData] =
    useState<LanguagePreferenceFormData>({
      updatedPreferredLanguage: state.userProfile?.preferredLanguage || "",
      languageCode: routeLanguage,
    });

  const { trackEvent } = useFormTracking({
    formId: LANGUAGE_PREFERENCE_ANALYTICS.FLOW_ID,
  });

  useWizardPageTracking(wizardStep, LANGUAGE_PAGE_BY_STEP);

  // Sync wizardStep with location.state when it changes (e.g., after navigation)
  useEffect(() => {
    const stepFromState = (
      location.state as { step?: LanguagePreferenceWizardStep } | null
    )?.step;
    if (stepFromState) {
      setWizardStep(stepFromState);
    }
  }, [location.state]);

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      document.getElementById("language-preference-step-heading")?.focus();
    });

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [wizardStep, localLoading]);

  const { t } = useTranslation(["security", "common"]);

  const { updateProfileSuccess } = userProfileDispatch(dispatch);

  const handleLanguageFormChange = (updatedPreferredLanguage: string) => {
    trackEvent({
      event: GA_FORM_EVENTS.FORM_STEP_START,
      step: LANGUAGE_PREFERENCE_ANALYTICS.STEPS.SELECT_LANGUAGE,
    });

    const languageCode = convertLanguageToLanguageCode(
      updatedPreferredLanguage,
    ) as LanguagePreferenceFormData["languageCode"];

    setLanguageFormData({
      updatedPreferredLanguage,
      languageCode,
    });
  };

  const handleSubmitLanguageForm = () => {
    trackEvent({
      event: GA_FORM_EVENTS.FORM_SUBMIT,
      step: LANGUAGE_PREFERENCE_ANALYTICS.STEPS.SELECT_LANGUAGE,
    });

    setWizardStep("confirmUpdate");
    trackEvent({
      event: GA_FORM_EVENTS.FORM_STEP_CHANGE,
      step: LANGUAGE_PREFERENCE_ANALYTICS.STEPS.CONFIRM_UPDATE,
    });
  };

  const saveUpdatedLanguagePreferences = async () => {
    try {
      setLocalLoading(true);
      setErrorCode("");

      const result = await authService.update_my_user_profile({
        preferredLanguage: languageFormData.updatedPreferredLanguage,
        user_id: state.userProfile?.id,
      });
      const response = result as AuthServiceResponse<UserProfile>;

      if (response?.data) {
        setErrorCode("");
        updateProfileSuccess(response.data);
        trackEvent({
          event: GA_FORM_EVENTS.FORM_SUBMIT_COMPLETE,
          step: LANGUAGE_PREFERENCE_ANALYTICS.STEPS.SUCCESS,
        });

        const successLanguageCode = convertLanguageToLanguageCode(
          response.data.preferredLanguage || routeLanguage,
        ) as LanguagePreferenceFormData["languageCode"];

        if (successLanguageCode !== routeLanguage) {
          // Language changed — navigate to the new language URL immediately so
          // switches locale, but keep the same base path and use state for step
          navigate(
            path(PAGES.editLanguagePreferences, {
              language: successLanguageCode,
            }),
            {
              replace: true,
              state: { step: "success" as LanguagePreferenceWizardStep },
            },
          );
        } else {
          setWizardStep("success");
        }
      } else {
        setErrorCode("LANGUAGE_UPDATE_FAILED");
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_END,
          step: LANGUAGE_PREFERENCE_ANALYTICS.STEPS.SELECT_LANGUAGE,
          error: "LANGUAGE_UPDATE_FAILED",
        });
      }
    } catch (error) {
      const message = getApiErrorMessage(error);
      if (message) {
        setErrorCode(message);
        trackEvent({
          event: GA_FORM_EVENTS.FORM_STEP_END,
          step: LANGUAGE_PREFERENCE_ANALYTICS.STEPS.SELECT_LANGUAGE,
          error: message,
        });
      }
    } finally {
      setLocalLoading(false);
    }
  };

  const handleBackToProfile = () => {
    navigate(path(PAGES.ProfileHome, { language: routeLanguage }), {
      state: { focusPageHeading: true },
    });
  };

  let errorMessage = errorCode
    ? t(`Error.${errorCode}`, { ns: "common", defaultValue: "" }) || errorCode
    : "";

  const steps: Record<LanguagePreferenceWizardStep, ReactNode> = {
    editLanguage: (
      <EditLanguagePreferences
        languageFormData={languageFormData}
        onLanguageFormChange={handleLanguageFormChange}
        onNext={handleSubmitLanguageForm}
        onCancel={handleBackToProfile}
        errorMessage={errorMessage}
        setErrorCode={setErrorCode}
      />
    ),
    confirmUpdate: (
      <ConfirmUpdate
        languageFormData={languageFormData}
        onConfirm={() => {
          trackEvent({
            event: GA_FORM_EVENTS.FORM_SUBMIT,
            step: LANGUAGE_PREFERENCE_ANALYTICS.STEPS.CONFIRM_UPDATE,
          });
          trackEvent({
            event: GA_FORM_EVENTS.FORM_STEP_START,
            step: LANGUAGE_PREFERENCE_ANALYTICS.STEPS.CONFIRM_UPDATE,
          });
          return saveUpdatedLanguagePreferences();
        }}
        onCancel={handleBackToProfile}
        errorMessage={errorMessage}
        setErrorCode={setErrorCode}
        localLoading={localLoading}
      />
    ),
    success: (
      <SuccessfullyUpdated
        languageFormData={languageFormData}
        onBackToProfile={handleBackToProfile}
      />
    ),
  };

  return (
    <main>
      {localLoading ? (
        <Loader text={t("OtpSelection.loading")} />
      ) : (
        <StepContent
          StepComponent={steps[wizardStep]}
          errorCode={wizardStep === "success" ? "" : errorCode}
          language={routeLanguage}
        />
      )}
    </main>
  );
}
