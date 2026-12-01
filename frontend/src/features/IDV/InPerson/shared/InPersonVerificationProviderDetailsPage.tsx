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
import { type CSSProperties, useMemo, useState } from "react";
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
import type { IdentityDocument } from "../../api/identityDocumentsApi";
import {
  getIdDetailsFormVariant,
  getLocalizedName,
  getSimpleApprovedDocName,
  getSimpleIdName,
  isProvinceScopedDocument,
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
import {
  type VerificationProvider,
  useProviderConfig,
} from "../hooks/useProviderConfig";
import type { ApprovedDocumentValue } from "../../data/approvedDocuments";
import IdentityApplicantFields from "./IdentityApplicantFields";

const ERROR_SUMMARY_ID = "in-person-verification-provider-id-details-error-summary";
const CANADA_COUNTRY_CODE = "CA";
const ID_TYPE_BY_DOCUMENT: Record<string, string> = {
  DRIVERS_LICENCE: "driverLicence",
  PASSPORT: "passport",
  PROVINCIAL_PHOTO_ID: "photoIDServiceCard",
  PROVINCIAL_HEALTH_CARD: "photoIDHealthCard",
  PERMANENT_RESIDENT_CARD: "canadianPRCard",
  INDIAN_STATUS_CARD: "indianStatus",
  COMBO_CARD: "COMBO_CARD",
};

const ADDRESS_FIELD_SPACING = {
  "--gcds-input-margin": "0 0 2.5rem",
  "--gcds-select-margin": "0 0 2.5rem",
} as CSSProperties;

const DATE_INPUT_NO_TRAILING_SPACE = {
  "--gcds-input-margin": "0",
  "--gcds-select-margin": "0",
} as CSSProperties;

const FIELD_IDS: Record<keyof CanadaPostIdDetailsErrorCodes, string> = {
  idExpiryDate: "id-expiry-date-input",
  documentOptionId: "select-document-option",
  province: "select-province",
  firstName: "first-name-input",
  lastName: "last-name-input",
  dateOfBirth: "date-of-birth-input",
  address: "address-input",
  cityTown: "city-town-input",
  postalCode: "postal-code-input",
};

export type InPersonVerificationProviderIdDetailsLocationState = {
  document?: IdentityDocument;
  idType?: ApprovedDocumentValue;
  formData?: CanadaPostIdDetailsFormData;
  proofOfAddressAcknowledged?: boolean;
  proofOfAddress?: string;
};

interface InPersonVerificationProviderDetailsPageProps {
  provider: VerificationProvider;
}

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

  const config = useProviderConfig(provider, language ?? "en", journeyType ?? "");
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
  const issuerIsProvince = selectedDocument
    ? isProvinceScopedDocument(selectedDocument)
    : false;
  const showProvince = isCanadaPost && !issuerIsProvince;
  const idHasAddress =
    selectedDocument?.options.some(
      (option) => option.requires_proof === false,
    ) ?? false;

  // Service Canada specific logic
  const isDriverLicence = idType === "driverLicence";
  const showAddressFields =
    (idType === "driverLicence" ||
    idType === "photoIDServiceCard" ||
    idType === "COMBO_CARD") ?? false;

  // ✅ ALL HOOKS MUST BE BEFORE EARLY RETURNS
  const [formData, setFormData] = useState<CanadaPostIdDetailsFormData>(() => ({
    documentOptionId:
      isCanadaPost && variant === "passport"
        ? String(
            selectedDocument?.options.find(
              (option) => option.country_code === CANADA_COUNTRY_CODE,
            )?.id ??
              selectedDocument?.options[0]?.id ??
              "",
          )
        : isCanadaPost && selectedDocument?.options.length === 1
          ? String(selectedDocument.options[0].id)
          : idType ?? "",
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
    return [
      showProvince ? FIELD_IDS.province : null,
    ].filter((id): id is string => id !== null);
  }, [isCanadaPost, showProvince]);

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
    ? { showProvince, idHasAddress }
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
      ? dobMessages[errorCodes.dateOfBirth as SharedDateOfBirthErrorCode].summary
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
      try {
        const response =
          await inPersonIdentityVerificationApi.sendInPersonVerificationCode({
            verificationProvider: "canada_post",
            applicant: {
              firstName: formData.firstName,
              lastName: formData.lastName,
              dateOfBirth: formData.dateOfBirth,
              address: {
                streetAddress: formData.address,
                locality: formData.cityTown,
                region:
                  formData.province || selectedOption?.province_code || undefined,
                postalCode: formData.postalCode,
                country: CANADA_COUNTRY_CODE,
              },
              idType: ID_TYPE_BY_DOCUMENT[selectedDocument!.key],
            },
          });

        if (!response?.success) {
          setSubmissionError(t("common.error") || "An error occurred. Please try again.");
          return;
        }

        navigate(config.codePage, {
          state: {
            idvCode: response.data?.verificationCode,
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
        setSubmissionError(t("common.error") || "An error occurred. Please try again.");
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
                      country: CANADA_COUNTRY_CODE,
                    },
                  }
                : {}),
              idType,
            },
          });

        if (!response?.data?.verificationCode) {
          setSubmissionError(t("common.error") || "An error occurred. Please try again.");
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
        setSubmissionError(t("common.error") || "An error occurred. Please try again.");
      }
    }
  };

  const getHeadingKey = (): string => {
    if (isCanadaPost) {
      return variant === "passport"
        ? "CanadaPostIdDetails.passportHeading"
        : variant === "driverLicence"
          ? "CanadaPostIdDetails.driverLicenceHeading"
          : "CanadaPostIdDetails.defaultHeading";
    }
    return "ServiceCanadaCentre.enterDetailsHeading";
  };

  const getHeadingText = (): string => {
    if (isCanadaPost && selectedDocument) {
      return `Enter your ${getSimpleIdName(selectedDocument.key, currentLanguage)} details`;
    }
    if (!isCanadaPost && idType) {
      return `Enter your ${getSimpleApprovedDocName(idType, currentLanguage)} details`;
    }
    return t(getHeadingKey());
  };

  // Auto-select first available issuer option (removed user-visible select field)
  // The documentOptionId is automatically set in form initialization
  const canadaPostIssuerSelect = null;

  const canadaPostProvinceSelect = isCanadaPost && showProvince ? (
    <GcdsSelect
      id={FIELD_IDS.province}
      style={ADDRESS_FIELD_SPACING}
      selectId={FIELD_IDS.province}
      name={FIELD_IDS.province}
      label={t("CanadaPostIdDetails.provinceLabel")}
      lang={currentLanguage}
      value={formData.province}
      defaultValue={t("CanadaPostIdDetails.selectDefaultValue")}
      required
      errorMessage={fieldError("province")}
      onGcdsChange={updateField("province")}
    >
      {CANADIAN_PROVINCES_AND_TERRITORIES.map((province) => (
        <option key={province.code} value={province.code}>
          {province.labels[currentLanguage]}
        </option>
      ))}
    </GcdsSelect>
  ) : null;

  const serviceCanadaProvinceSelect = !isCanadaPost && showAddressFields ? (
    <GcdsSelect
      id={FIELD_IDS.province}
      selectId={FIELD_IDS.province}
      name={FIELD_IDS.province}
      label={t("ServiceCanadaCentre.provinceLabel")}
      lang={currentLanguage}
      value={formData.province}
      defaultValue={t("ServiceCanadaCentre.selectIdDropdownDefaultValue")}
      required={isDriverLicence}
      errorMessage={isDriverLicence ? fieldError("province") : ""}
      onGcdsChange={updateField("province")}
    >
      {CANADIAN_PROVINCES_AND_TERRITORIES.map((province) => (
        <option key={province.code} value={province.code}>
          {province.labels[currentLanguage]}
        </option>
      ))}
    </GcdsSelect>
  ) : null;

  if (isCanadaPost) {
    return (
      <GcdsContainer role="main">
        <form>
          <GcdsGrid columns="1" gap="450">
            <GcdsContainer>
              <GcdsHeading tag="h1">{getHeadingText()}</GcdsHeading>

              {submissionError && (
                <AccessibleNotice noticeRole="danger" noticeTitle={t("common.error")}>
                  {submissionError}
                </AccessibleNotice>
              )}

              {hasSubmitted && !isFormValid ? (
                <ErrorSummaryWithFocus
                  key={summaryFocusTrigger}
                  id={ERROR_SUMMARY_ID}
                  errorMessage={getValidationSummaryHeading(t)}
                  errorLinks={summaryErrors}
                  language={currentLanguage}
                />
              ) : null}
            </GcdsContainer>

            <GcdsContainer>
              {canadaPostIssuerSelect}

              <GcdsInput
                id={FIELD_IDS.firstName}
                inputId={FIELD_IDS.firstName}
                name={FIELD_IDS.firstName}
                lang={currentLanguage}
                label={t("VisitCanadaPost.givenNameLabel")}
                hint={t("VisitCanadaPost.givenNameHint")}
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
                label={t("VisitCanadaPost.familyNameLabel")}
                hint={t("VisitCanadaPost.familyNameHint")}
                value={formData.lastName}
                required
                errorMessage={fieldError("lastName")}
                onGcdsChange={updateField("lastName")}
              />

              <GcdsDateInput
                id={FIELD_IDS.dateOfBirth}
                style={DATE_INPUT_NO_TRAILING_SPACE}
                name={FIELD_IDS.dateOfBirth}
                legend={t("VisitCanadaPost.dobLabel")}
                format="full"
                lang={currentLanguage}
                value={formData.dateOfBirth}
                required
                errorMessage={
                  hasSubmitted && errorCodes.dateOfBirth
                    ? dobMessages[errorCodes.dateOfBirth as SharedDateOfBirthErrorCode].inline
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
                style={ADDRESS_FIELD_SPACING}
                inputId={FIELD_IDS.address}
                name={FIELD_IDS.address}
                lang={currentLanguage}
                label={t("VisitCanadaPost.addressLabel")}
                hint={t("VisitCanadaPost.addressHint")}
                value={formData.address}
                required={!idHasAddress}
                errorMessage={fieldError("address")}
                onGcdsChange={updateField("address")}
              />

              <GcdsInput
                id={FIELD_IDS.cityTown}
                style={ADDRESS_FIELD_SPACING}
                inputId={FIELD_IDS.cityTown}
                name={FIELD_IDS.cityTown}
                lang={currentLanguage}
                label={t("VisitCanadaPost.cityTownLabel")}
                value={formData.cityTown}
                required
                errorMessage={fieldError("cityTown")}
                onGcdsChange={updateField("cityTown")}
              />

              {canadaPostProvinceSelect}

              <GcdsInput
                id={FIELD_IDS.postalCode}
                style={ADDRESS_FIELD_SPACING}
                inputId={FIELD_IDS.postalCode}
                name={FIELD_IDS.postalCode}
                lang={currentLanguage}
                label={t("VisitCanadaPost.postalcodeLabel")}
                hint={t("CanadaPostIdDetails.postalCodeHint")}
                value={formData.postalCode}
                autocomplete="postal-code"
                required
                errorMessage={fieldError("postalCode")}
                onGcdsChange={updateField("postalCode")}
              />
            </GcdsContainer>
          </GcdsGrid>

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
              {t("CanadaPostIdDetails.continueButton")}
            </GcdsButton>
            <GcdsButton
              type="button"
              buttonRole="secondary"
              onGcdsClick={(event: Event) => {
                event.preventDefault();
                navigate(config.listPage);
              }}
            >
              {t("CanadaPostIdDetails.backButton")}
            </GcdsButton>
          </GcdsGrid>
        </form>
      </GcdsContainer>
    );
  }

  // Service Canada
  const serviceCanadaLabels = {
    idExpiry: t("ServiceCanadaCentre.idExpirationLabel"),
    idExpiryHint: t("ServiceCanadaCentre.idExpiryHint"),
    firstName: t("ServiceCanadaCentre.firstNameLabel"),
    firstNameHint: t("ServiceCanadaCentre.firstNameHint"),
    lastName: t("ServiceCanadaCentre.lastNameLabel"),
    lastNameHint: t("ServiceCanadaCentre.lastNameHint"),
    dateOfBirth: t("ServiceCanadaCentre.dateOfBirthdayLabel"),
    address: t("ServiceCanadaCentre.addressLabel"),
    addressHint: t("ServiceCanadaCentre.addressHint"),
    cityTown: t("ServiceCanadaCentre.cityTownLabel"),
    postalCode: t("ServiceCanadaCentre.postalcodeLabel"),
    postalCodeHint: t("ServiceCanadaCentre.postalcodeHint"),
  };

  return (
    <GcdsContainer role="main">
      <form>
        <GcdsGrid columns="1" gap="450">
          <GcdsContainer>
            <GcdsHeading tag="h1">{getHeadingText()}</GcdsHeading>
            {submissionError && (
              <AccessibleNotice noticeRole="danger" noticeTitle={t("common.error")}>
                {submissionError}
              </AccessibleNotice>
            )}
            {hasSubmitted && !isFormValid ? (
              <ErrorSummaryWithFocus
                key={summaryFocusTrigger}
                id={ERROR_SUMMARY_ID}
                errorMessage={getValidationSummaryHeading(t)}
                errorLinks={summaryErrors}
                language={currentLanguage}
              />
            ) : null}
          </GcdsContainer>

          <GcdsContainer>
            <IdentityApplicantFields
              formData={formData}
              currentLanguage={currentLanguage}
              labels={serviceCanadaLabels}
              fieldError={fieldError}
              dateOfBirthError={
                hasSubmitted && errorCodes.dateOfBirth
                  ? dobMessages[errorCodes.dateOfBirth as SharedDateOfBirthErrorCode].inline
                  : ""
              }
              showAddressFields={showAddressFields}
              requireAddressFields={false}
              updateField={updateField}
              provinceField={serviceCanadaProvinceSelect}
            />
          </GcdsContainer>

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
              {t("ServiceCanadaCentre.continueButton")}
            </GcdsButton>
            <GcdsButton
              type="button"
              buttonRole="secondary"
              onGcdsClick={(event: Event) => {
                event.preventDefault();
                navigate(config.listPage);
              }}
            >
              {t("ServiceCanadaCentre.backButton")}
            </GcdsButton>
          </GcdsGrid>
        </GcdsGrid>
      </form>
    </GcdsContainer>
  );
}
