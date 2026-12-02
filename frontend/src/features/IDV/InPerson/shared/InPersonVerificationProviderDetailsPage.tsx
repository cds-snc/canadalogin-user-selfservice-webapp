import {
  GcdsButton,
  GcdsContainer,
  GcdsDateInput,
  GcdsGrid,
  GcdsHeading,
  GcdsInput,
  GcdsSelect,
  GcdsText,
} from "@gcds-core/components-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useLocation, useNavigate, useParams } from "react-router";

import ErrorSummaryWithFocus from "../../../../components/ErrorSummaryWithFocus/ErrorSummaryWithFocus";
import AccessibleNotice from "../../../../components/InfoBlocks/AccessibleNotice";
import { inPersonIdentityVerificationApi } from "../../api/inPersonIdentityVerificationApi";
import {
  AVAILABLE_LANGUAGES,
  CANADIAN_PROVINCES_AND_TERRITORIES,
  DEV_ONLY_FEATURE,
} from "../../../../utils/constants";
import {
  getIdDetailsFormVariant,
  getIdDetailsHeadingKey,
  getLocalizedName,
} from "../../data/identityDocuments";
import useGcdsSelectWidth from "../../helpers/useGcdsSelectWidth";
import { formatDateOfBirthForDisplay } from "./validation/InPersonIdentity.validation";
import {
  type CanadaPostIdDetailsErrorCodes,
  type CanadaPostIdDetailsFormData,
  getCanadaPostIdDetailsValidation,
} from "../canada-post/validation/CanadaPostIdDetails.validation";
import {
  getAddressRequiredMessage,
  getCityRequiredMessage,
  getFirstNameRequiredOrInvalidMessage,
  getIdExpiryInvalidMessage,
  getIdExpiryRequiredMessage,
  getIdExpiryTooSoonMessage,
  getLastNameRequiredOrInvalidMessage,
  getPostalCodeRequiredOrInvalidMessage,
  getProvinceRequiredMessage,
  getSharedDateOfBirthMessages,
  getValidationSummaryHeading,
  type SharedDateOfBirthErrorCode,
} from "./validation/ErrorsDefinition";
import { useProviderConfig } from "../hooks/useProviderConfig";
import IdentityApplicantFields from "./IdentityApplicantFields";
import {
  FIELD_IDS,
  FORM_CONSTANTS,
  FORM_FIELD_STYLES,
  ID_TYPE_BY_DOCUMENT,
  type InPersonVerificationProviderDetailsPageProps,
  type InPersonVerificationProviderIdDetailsLocationState,
} from "./types";

export type { InPersonVerificationProviderIdDetailsLocationState };

export default function InPersonVerificationProviderDetailsPage({
  provider,
}: InPersonVerificationProviderDetailsPageProps) {
  const { t } = useTranslation("idv");
  const navigate = useNavigate();
  const location = useLocation();
  const { language, journeyType } = useParams();
  const currentLanguage =
    language === AVAILABLE_LANGUAGES.fr
      ? AVAILABLE_LANGUAGES.fr
      : AVAILABLE_LANGUAGES.en;

  const config = useProviderConfig(
    provider,
    language ?? "en",
    journeyType ?? "",
  );
  const locationState =
    location.state as InPersonVerificationProviderIdDetailsLocationState | null;

  const isCanadaPost = provider === "canada_post";

  // Canada Post uses IdentityDocument
  const selectedDocument = isCanadaPost ? locationState?.document : undefined;
  const idType = !isCanadaPost ? locationState?.idType : undefined;

  // Canada Post specific logic
  const variant = selectedDocument
    ? getIdDetailsFormVariant(selectedDocument.key)
    : "default";
  const idHasAddress =
    selectedDocument?.options.some(
      (option) => option.requires_proof === false,
    ) ?? false;

  // Service Canada specific logic
  const isDriverLicence = idType === "driverLicence";
  const showAddressFields =
    (idType === "driverLicence" ||
      idType === "photoIDServiceCard" ||
      idType === "COMBO_CARD") ??
    false;

  // ✅ ALL HOOKS MUST BE BEFORE EARLY RETURNS
  const [formData, setFormData] = useState<CanadaPostIdDetailsFormData>(() => ({
    documentOptionId:
      isCanadaPost && variant === "passport"
        ? String(
            selectedDocument?.options.find(
              (option) =>
                option.country_code === FORM_CONSTANTS.CANADA_COUNTRY_CODE,
            )?.id ??
              selectedDocument?.options[0]?.id ??
              "",
          )
        : isCanadaPost && selectedDocument?.options.length === 1
          ? String(selectedDocument.options[0].id)
          : (idType ?? ""),
    province: "",
    firstName: "",
    lastName: "",
    dateOfBirth: "",
    address: "",
    cityTown: "",
    postalCode: "",
    ...locationState?.formData,
  }));
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [summaryFocusTrigger, setSummaryFocusTrigger] = useState(0);
  const [submissionError, setSubmissionError] = useState<string>("");

  const selectElementIds = useMemo(() => {
    if (!isCanadaPost) {
      return [];
    }
    return [FIELD_IDS.province].filter((id): id is string => id !== null);
  }, [isCanadaPost]);

  useGcdsSelectWidth(selectElementIds);

  // ✅ EARLY RETURNS MUST BE AFTER ALL HOOKS
  if (!isCanadaPost && DEV_ONLY_FEATURE === false) {
    return null;
  }

  // Check if we have required state
  if (isCanadaPost && !selectedDocument) {
    return <Navigate to={config.listPage} replace />;
  }
  if (!isCanadaPost && !idType) {
    return <Navigate to={config.listPage} replace />;
  }

  // Validation
  const validationOptions = isCanadaPost
    ? { idHasAddress }
    : {
        showCountry: false,
        showProvince: isDriverLicence,
        requireAddressFields: false,
      };
  const { isFormValid, errorCodes } = getCanadaPostIdDetailsValidation(
    formData,
    validationOptions as any,
  );

  const dobMessages = getSharedDateOfBirthMessages(t);
  const errorMessages: Record<keyof CanadaPostIdDetailsErrorCodes, string> = {
    idExpiryDate:
      errorCodes.idExpiryDate === "too_soon"
        ? getIdExpiryTooSoonMessage(t)
        : errorCodes.idExpiryDate === "invalid"
          ? getIdExpiryInvalidMessage(t)
          : getIdExpiryRequiredMessage(t),
    documentOptionId: isCanadaPost
      ? getProvinceRequiredMessage(t)
      : getIdExpiryRequiredMessage(t),
    province: getProvinceRequiredMessage(t),
    firstName: getFirstNameRequiredOrInvalidMessage(t),
    lastName: getLastNameRequiredOrInvalidMessage(t),
    dateOfBirth: errorCodes.dateOfBirth
      ? dobMessages[errorCodes.dateOfBirth as SharedDateOfBirthErrorCode]
          .summary
      : "",
    address: getAddressRequiredMessage(t),
    cityTown: getCityRequiredMessage(t),
    postalCode: getPostalCodeRequiredOrInvalidMessage(t),
  };

  const fieldError = (field: keyof CanadaPostIdDetailsErrorCodes) =>
    hasSubmitted && errorCodes[field] ? errorMessages[field] : "";

  const summaryErrors = Object.fromEntries(
    (Object.keys(FIELD_IDS) as (keyof CanadaPostIdDetailsErrorCodes)[])
      .filter((field) => errorCodes[field])
      .map((field) => [`#${FIELD_IDS[field]}`, errorMessages[field]]),
  );

  const updateField =
    (field: keyof CanadaPostIdDetailsFormData) => (event: CustomEvent) => {
      const target = event.target as
        HTMLInputElement | HTMLSelectElement | null;
      const value = target?.value ?? "";
      setFormData((previous) => ({ ...previous, [field]: value }));
    };

  const selectedOption = isCanadaPost
    ? selectedDocument?.options.find(
        (option) => String(option.id) === formData.documentOptionId,
      )
    : undefined;

  const onContinue = async () => {
    setHasSubmitted(true);
    setSubmissionError("");

    if (!isFormValid) {
      setSummaryFocusTrigger((previous) => previous + 1);
      return;
    }

    if (isCanadaPost) {
      // Canada Post: Check proof of address requirement
      if (
        selectedOption?.requires_proof &&
        !locationState?.proofOfAddressAcknowledged
      ) {
        navigate(config.proofOfAddressPage!, {
          state: { document: selectedDocument, formData },
        });
        return;
      }

      // Send Canada Post verification
      // TODO: Once Canada Post API is fully implemented, remove the Service Canada fallback
      // and use the response directly. For now, we fallback to Service Canada to avoid breaking the flow.
      try {
        const response =
          await inPersonIdentityVerificationApi.sendInPersonVerificationCode({
            verificationProvider: "service_canada",
            // TODO: Update this to use the CanadaPost API
            // currently, we don't support canada_post directly, using service_canada as a fallback
            applicant: {
              firstName: formData.firstName,
              lastName: formData.lastName,
              dateOfBirth: formData.dateOfBirth,
              address: {
                streetAddress: formData.address,
                locality: formData.cityTown,
                region:
                  formData.province ||
                  selectedOption?.province_code ||
                  undefined,
                postalCode: formData.postalCode,
                country: FORM_CONSTANTS.CANADA_COUNTRY_CODE,
              },
              idType: ID_TYPE_BY_DOCUMENT[selectedDocument!.key],
            },
          });

        if (!response?.data?.verificationCode) {
          console.warn(
            "Canada Post API did not return verificationCode, falling back to Service Canada",
            response?.data,
          );
          // Fallback to Service Canada flow
        } else {
          navigate(config.codePage, {
            state: {
              idvCode: response.data.verificationCode,
              givenName: formData.firstName,
              lastName: formData.lastName,
              dateOfBirth: formatDateOfBirthForDisplay(
                formData.dateOfBirth,
                currentLanguage,
              ),
              idSelected: getLocalizedName(selectedDocument!, currentLanguage),
              verificationExpiresAt: response.data.verificationExpiresAt,
              verificationValidityDays: response.data.verificationValidityDays,
              proofOfAddressRequired: selectedOption?.requires_proof === true,
              document: selectedDocument,
              formData,
            },
          });
          return;
        }
      } catch (error) {
        console.warn(
          "Error sending Canada Post verification code, falling back to Service Canada:",
          error,
        );
        // Continue to Service Canada fallback below
      }

      // Service Canada fallback for Canada Post
      try {
        const response =
          await inPersonIdentityVerificationApi.sendInPersonVerificationCode({
            verificationProvider: "service_canada",
            applicant: {
              firstName: formData.firstName,
              lastName: formData.lastName,
              dateOfBirth: formData.dateOfBirth,
              address: {
                streetAddress: formData.address,
                locality: formData.cityTown,
                region:
                  formData.province ||
                  selectedOption?.province_code ||
                  undefined,
                postalCode: formData.postalCode,
                country: FORM_CONSTANTS.CANADA_COUNTRY_CODE,
              },
              idType: ID_TYPE_BY_DOCUMENT[selectedDocument!.key],
            },
          });

        if (!response?.data?.verificationCode) {
          console.error(
            "Service Canada API returned no verificationCode",
            response?.data,
          );
          setSubmissionError(
            t("common.error") || "An error occurred. Please try again.",
          );
          return;
        }

        navigate(config.codePage, {
          state: {
            idvCode: response.data.verificationCode,
            givenName: formData.firstName,
            lastName: formData.lastName,
            dateOfBirth: formatDateOfBirthForDisplay(
              formData.dateOfBirth,
              currentLanguage,
            ),
            idSelected: getLocalizedName(selectedDocument!, currentLanguage),
            verificationExpiresAt: response.data.verificationExpiresAt,
            verificationValidityDays: response.data.verificationValidityDays,
            proofOfAddressRequired: selectedOption?.requires_proof === true,
            document: selectedDocument,
            formData,
          },
        });
      } catch (error) {
        console.error(
          "Error with fallback Service Canada verification code:",
          error,
        );
        setSubmissionError(
          t("common.error") || "An error occurred. Please try again.",
        );
      }
    } else {
      // Service Canada: Send verification
      try {
        const response =
          await inPersonIdentityVerificationApi.sendInPersonVerificationCode({
            verificationProvider: "service_canada",
            applicant: {
              firstName: formData.firstName,
              lastName: formData.lastName,
              dateOfBirth: formData.dateOfBirth,
              ...(showAddressFields && formData.address.trim()
                ? {
                    address: {
                      streetAddress: formData.address,
                      locality: formData.cityTown,
                      region: formData.province,
                      postalCode: formData.postalCode,
                      country: FORM_CONSTANTS.CANADA_COUNTRY_CODE,
                    },
                  }
                : {}),
              idType,
            },
          });

        if (!response) {
          console.error("sendInPersonVerificationCode returned undefined");
          setSubmissionError(
            t("common.error") || "An error occurred. Please try again.",
          );
          return;
        }

        if (!response?.data?.verificationCode) {
          console.error("API returned no verificationCode", response.data);
          setSubmissionError(
            t("common.error") || "An error occurred. Please try again.",
          );
          return;
        }

        navigate(config.codePage, {
          state: {
            idvCode: response.data.verificationCode,
            firstName: formData.firstName,
            lastName: formData.lastName,
            dateOfBirth: formatDateOfBirthForDisplay(
              formData.dateOfBirth,
              currentLanguage,
            ),
            idType,
            verificationExpiresAt: response.data.verificationExpiresAt,
            verificationValidityDays: response.data.verificationValidityDays,
            formData,
          },
        });
      } catch (error) {
        console.error("Error sending verification code:", error);
        setSubmissionError(
          t("common.error") || "An error occurred. Please try again.",
        );
      }
    }
  };

  const getHeadingKey = (): string => {
    if (isCanadaPost && selectedDocument) {
      return getIdDetailsHeadingKey(selectedDocument.key);
    }
    if (!isCanadaPost && idType) {
      const docKey = Object.entries(ID_TYPE_BY_DOCUMENT).find(
        ([, value]) => value === idType,
      )?.[0] as any;
      if (docKey) {
        return getIdDetailsHeadingKey(docKey);
      }
    }
    return "ServiceCanadaCentre.enterDetailsHeading";
  };

  const getHeadingText = (): string => {
    return t(getHeadingKey());
  };

  // Auto-select first available issuer option (removed user-visible select field)
  // The documentOptionId is automatically set in form initialization
  const canadaPostIssuerSelect = null;

  const provinceSelect =
    isCanadaPost || (!isCanadaPost && showAddressFields) ? (
      <GcdsSelect
        id={FIELD_IDS.province}
        style={FORM_FIELD_STYLES.addressFieldSpacing}
        selectId={FIELD_IDS.province}
        name={FIELD_IDS.province}
        label={t("InPersonDetailsConfig.provinceLabel")}
        lang={currentLanguage}
        value={formData.province}
        defaultValue={t("InPersonDetailsConfig.selectDefaultValue")}
        required={isCanadaPost || isDriverLicence}
        errorMessage={
          isCanadaPost || isDriverLicence ? fieldError("province") : ""
        }
        onGcdsChange={updateField("province")}
      >
        {CANADIAN_PROVINCES_AND_TERRITORIES.map((province) => (
          <option key={province.code} value={province.code}>
            {province.labels[currentLanguage]}
          </option>
        ))}
      </GcdsSelect>
    ) : null;

  // Labels for IdentityApplicantFields (used by Service Canada)
  const applicantFieldsLabels = {
    idExpiry: t("ServiceCanadaCentre.idExpirationLabel"),
    idExpiryHint: t("ServiceCanadaCentre.idExpiryHint"),
    firstName: t("InPersonDetailsConfig.firstNameLabel"),
    firstNameHint: t("InPersonDetailsConfig.firstNameHint"),
    lastName: t("InPersonDetailsConfig.lastNameLabel"),
    lastNameHint: t("InPersonDetailsConfig.lastNameHint"),
    dateOfBirth: t("InPersonDetailsConfig.dateOfBirthLabel"),
    address: t("InPersonDetailsConfig.addressLabel"),
    addressHint: t("InPersonDetailsConfig.addressHint"),
    cityTown: t("InPersonDetailsConfig.cityTownLabel"),
    postalCode: t("InPersonDetailsConfig.postalCodeLabel"),
    postalCodeHint: t("InPersonDetailsConfig.postalCodeHint"),
  };

  // Canada Post fields component
  const canadaPostFields = isCanadaPost ? (
    <>
      {canadaPostIssuerSelect}

      <GcdsInput
        id={FIELD_IDS.firstName}
        inputId={FIELD_IDS.firstName}
        name={FIELD_IDS.firstName}
        lang={currentLanguage}
        label={t("InPersonDetailsConfig.firstNameLabel")}
        hint={t("InPersonDetailsConfig.firstNameHint")}
        value={formData.firstName}
        required
        errorMessage={fieldError("firstName")}
        onGcdsChange={updateField("firstName")}
      />

      <GcdsInput
        id={FIELD_IDS.lastName}
        inputId={FIELD_IDS.lastName}
        name={FIELD_IDS.lastName}
        lang={currentLanguage}
        label={t("InPersonDetailsConfig.lastNameLabel")}
        hint={t("InPersonDetailsConfig.lastNameHint")}
        value={formData.lastName}
        required
        errorMessage={fieldError("lastName")}
        onGcdsChange={updateField("lastName")}
      />

      <GcdsDateInput
        id={FIELD_IDS.dateOfBirth}
        style={FORM_FIELD_STYLES.dateInputNoTrailingSpace}
        name={FIELD_IDS.dateOfBirth}
        legend={t("InPersonDetailsConfig.dateOfBirthLabel")}
        format="full"
        lang={currentLanguage}
        value={formData.dateOfBirth}
        required
        errorMessage={
          hasSubmitted && errorCodes.dateOfBirth
            ? dobMessages[errorCodes.dateOfBirth as SharedDateOfBirthErrorCode]
                .inline
            : ""
        }
        onGcdsChange={updateField("dateOfBirth")}
      />

      <GcdsHeading
        tag="h3"
        marginBottom="200"
        style={{ marginBlockStart: "1rem" }}
      >
        {t("VisitCanadaPost.addressHeading")}
      </GcdsHeading>
      <GcdsText marginBottom="500">
        {idHasAddress
          ? t("VisitCanadaPost.addressDescriptionWithAddress")
          : t("VisitCanadaPost.addressDescription")}
      </GcdsText>

      <GcdsInput
        id={FIELD_IDS.address}
        style={FORM_FIELD_STYLES.addressFieldSpacing}
        inputId={FIELD_IDS.address}
        name={FIELD_IDS.address}
        lang={currentLanguage}
        label={t("InPersonDetailsConfig.addressLabel")}
        hint={t("InPersonDetailsConfig.addressHint")}
        value={formData.address}
        required={!idHasAddress || isCanadaPost}
        errorMessage={fieldError("address")}
        onGcdsChange={updateField("address")}
      />

      <GcdsInput
        id={FIELD_IDS.cityTown}
        style={FORM_FIELD_STYLES.addressFieldSpacing}
        inputId={FIELD_IDS.cityTown}
        name={FIELD_IDS.cityTown}
        lang={currentLanguage}
        label={t("InPersonDetailsConfig.cityTownLabel")}
        value={formData.cityTown}
        required
        errorMessage={fieldError("cityTown")}
        onGcdsChange={updateField("cityTown")}
      />

      {provinceSelect}

      <GcdsInput
        id={FIELD_IDS.postalCode}
        style={FORM_FIELD_STYLES.addressFieldSpacing}
        inputId={FIELD_IDS.postalCode}
        name={FIELD_IDS.postalCode}
        lang={currentLanguage}
        label={t("InPersonDetailsConfig.postalCodeLabel")}
        hint={t("InPersonDetailsConfig.postalCodeHint")}
        value={formData.postalCode}
        autocomplete="postal-code"
        required
        errorMessage={fieldError("postalCode")}
        onGcdsChange={updateField("postalCode")}
      />
    </>
  ) : (
    <IdentityApplicantFields
      formData={formData}
      currentLanguage={currentLanguage}
      labels={applicantFieldsLabels}
      fieldError={fieldError}
      dateOfBirthError={
        hasSubmitted && errorCodes.dateOfBirth
          ? dobMessages[errorCodes.dateOfBirth as SharedDateOfBirthErrorCode]
              .inline
          : ""
      }
      showAddressFields={showAddressFields}
      requireAddressFields={false}
      updateField={updateField}
      provinceField={provinceSelect}
    />
  );

  const buttonText = isCanadaPost
    ? {
        continue: t("CanadaPostIdDetails.continueButton"),
        back: t("CanadaPostIdDetails.backButton"),
      }
    : {
        continue: t("ServiceCanadaCentre.continueButton"),
        back: t("ServiceCanadaCentre.backButton"),
      };

  return (
    <GcdsContainer role="main">
      <form>
        <GcdsGrid columns="1" gap="450">
          <GcdsContainer>
            <GcdsHeading tag="h1">{getHeadingText()}</GcdsHeading>

            {submissionError && (
              <AccessibleNotice
                noticeRole="danger"
                noticeTitle={t("common.error")}
              >
                {submissionError}
              </AccessibleNotice>
            )}

            {hasSubmitted && !isFormValid ? (
              <ErrorSummaryWithFocus
                key={summaryFocusTrigger}
                id={FORM_CONSTANTS.ERROR_SUMMARY_ID}
                errorMessage={getValidationSummaryHeading(t)}
                errorLinks={summaryErrors}
                language={currentLanguage}
              />
            ) : null}
          </GcdsContainer>

          <GcdsContainer>{canadaPostFields}</GcdsContainer>

          <GcdsGrid
            columns="1"
            columnsDesktop="max-content max-content"
            gap="200"
          >
            <GcdsButton
              type="button"
              onGcdsClick={(event: Event) => {
                event.preventDefault();
                void onContinue();
              }}
            >
              {buttonText.continue}
            </GcdsButton>
            <GcdsButton
              type="button"
              buttonRole="secondary"
              onGcdsClick={(event: Event) => {
                event.preventDefault();
                navigate(config.listPage);
              }}
            >
              {buttonText.back}
            </GcdsButton>
          </GcdsGrid>
        </GcdsGrid>
      </form>
    </GcdsContainer>
  );
}
