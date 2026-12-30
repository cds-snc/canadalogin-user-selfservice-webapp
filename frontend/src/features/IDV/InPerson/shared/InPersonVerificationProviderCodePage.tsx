import {
  GcdsButton,
  GcdsContainer,
  GcdsGrid,
  GcdsHeading,
  GcdsIcon,
  GcdsLink,
  GcdsText,
} from "@gcds-core/components-react";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useLocation, useNavigate, useParams } from "react-router";
import BarcodeDisplay from "../../helpers/BarcodeDisplay";
import { useUser } from "../../../../components/Providers/useUser";
import { authService } from "../../../../services/authService";
import governmentBannerImage from "../../../../assets/images/gov-canada-banner.svg";
import { PAGES } from "../../../../utils/constants";
import { path } from "../../../../utils/routeHelpers";
import AcceptableProofOfAddressDocuments from "../../components/AcceptableProofOfAddressDocuments";
import { formatDateOfBirthForDisplay } from "./validation/InPersonIdentity.validation";
import {
  APPROVED_DOCUMENT_VALUES,
  type ApprovedDocumentValue,
} from "../../data/approvedDocuments";
import {
  type VerificationProvider,
  useProviderConfig,
} from "../hooks/useProviderConfig";
import "../canada-post/css/ProofingBarcodeCanadaPostPage.css";
import "../canada-post/css/ProofingBarcodeCanadaPostPage.print.css";
import "../service-canada/css/ServiceCanadaCentreIDVCodePage.css";
import "../service-canada/css/ServiceCanadaCentreIDVCodePage.print.css";

type InPersonVerificationProviderCodePageState = {
  idvCode?: string;
  email?: string;
  givenName?: string;
  firstName?: string;
  lastName?: string;
  dateOfBirth?: string;
  idSelected?: string;
  idType?: string;
  verificationExpiresAt?: string;
  verificationValidityDays?: number;
  proofOfAddressRequired?: boolean;
  document?: any;
  formData?: any;
};

const APPROVED_DOCUMENT_VALUE_SET = new Set<string>(APPROVED_DOCUMENT_VALUES);

const isApprovedDocumentValue = (
  value: string,
): value is ApprovedDocumentValue => APPROVED_DOCUMENT_VALUE_SET.has(value);

const formatCodeWithHyphens = (code: string): string => {
  const normalizedCode = code.replace(/-/g, "").trim();
  return normalizedCode.match(/.{1,3}/g)?.join("-") ?? normalizedCode;
};

interface InPersonVerificationProviderCodePageProps {
  provider: VerificationProvider;
}

interface ProviderCodeConfig {
  containerClass: string;
  sectionClass: string;
  contentClass: string;
  printBannerClass: string;
  printBannerImageClass: string;
  printHideClass: string;
  printShowClass: string;
  codeValueClass: string;
  sectionTitleClass: string;
  detailClass: string;
  headingKey: string;
  yourInformationHeadingKey: string;
  whatToBringHeadingKey: string;
  codeLabel: string;
  findNearestLink?: string;
  findNearestButton?: string;
}

const getProviderConfig = (
  provider: VerificationProvider,
): ProviderCodeConfig => {
  if (provider === "canada_post") {
    return {
      containerClass: "canada-post-idv-code-page",
      sectionClass: "canada-post-code-card",
      contentClass: "canada-post-code-content",
      printBannerClass: "canada-post-print-banner",
      printBannerImageClass: "visit-canada-post-print-banner-image",
      printHideClass: "canada-post-print-hide",
      printShowClass: "canada-post-code-notice",
      codeValueClass: "",
      sectionTitleClass: "canada-post-code-section-title",
      detailClass: "",
      headingKey: "ProofingBarcodeCanadaPost.heading",
      yourInformationHeadingKey:
        "ProofingBarcodeCanadaPost.yourInformationHeading",
      whatToBringHeadingKey: "ProofingBarcodeCanadaPost.whatToBringHeading",
      codeLabel: "ProofingBarcodeCanadaPost.codeLabel",
      findNearestLink: "ProofingBarcodeCanadaPost.findNearestPostOfficeLink",
      findNearestButton: "ProofingBarcodeCanadaPost.findNearestTitle",
    };
  }
  // Service Canada
  return {
    containerClass: "service-canada-idv-code-page",
    sectionClass: "service-canada-code-card",
    contentClass: "service-canada-code-content",
    printBannerClass: "service-canada-print-banner",
    printBannerImageClass: "service-canada-print-banner-image",
    printHideClass: "service-canada-print-hide",
    printShowClass: "service-canada-code-notice",
    codeValueClass: "service-canada-code-value",
    sectionTitleClass: "service-canada-code-section-title",
    detailClass: "service-canada-code-detail",
    headingKey: "ServiceCanadaCentreCode.heading",
    yourInformationHeadingKey: "ServiceCanadaCentreCode.yourInformationHeading",
    whatToBringHeadingKey: "ServiceCanadaCentreCode.whatToBringHeading",
    codeLabel: "ServiceCanadaCentreCode.codeLabel",
    findNearestButton: "ServiceCanadaCentreCode.findCentreButton",
  };
};

export default function InPersonVerificationProviderCodePage({
  provider,
}: InPersonVerificationProviderCodePageProps) {
  const { t } = useTranslation("idv");
  const { t: tCommon } = useTranslation("common");
  const { state, refreshIdentityVerificationClaims } = useUser();
  const { language, journeyType } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [isSigningOut, setIsSigningOut] = useState(false);

  const config = useProviderConfig(
    provider,
    language ?? "en",
    journeyType ?? "",
  );
  const isCanadaPost = provider === "canada_post";
  const providerConfig = getProviderConfig(provider);

  const locationState =
    (location.state as InPersonVerificationProviderCodePageState | null) ??
    null;

  const idvCode = locationState?.idvCode ?? null;
  const email = state?.userProfile?.userName ?? "";

  useEffect(() => {
    if (idvCode) {
      void refreshIdentityVerificationClaims();
    }
  }, [idvCode, refreshIdentityVerificationClaims]);

  // Check required state
  if (!idvCode) {
    return <Navigate to={config.listPage} replace />;
  }

  // In-person shared data
  const givenName = locationState?.givenName?.trim() || "--";
  const lastName = locationState?.lastName?.trim() || "--";
  const dateOfBirth = formatDateOfBirthForDisplay(
    locationState?.dateOfBirth?.trim() || "--",
  );
  const idSelected = locationState?.idSelected?.trim() || "--";
  const address = locationState?.formData?.address?.trim();
  const proofOfAddressRequired = isCanadaPost
    ? locationState?.proofOfAddressRequired === true
    : false;

  // Provider-specific processing
  const barcodeValue = isCanadaPost ? idvCode : undefined;
  const formattedIdvCode = !isCanadaPost
    ? idvCode
      ? formatCodeWithHyphens(idvCode)
      : null
    : null;
  const rawServiceCanadaIdType = !isCanadaPost
    ? locationState?.idType?.trim() || ""
    : "";
  const serviceCanadaIdSelectedText = rawServiceCanadaIdType
    ? isApprovedDocumentValue(rawServiceCanadaIdType)
      ? t(`ApprovedDocuments.${rawServiceCanadaIdType}`)
      : rawServiceCanadaIdType
    : "--";

  // Shared data (works for both)
  const firstName = !isCanadaPost
    ? locationState?.firstName?.trim() || "--"
    : givenName;
  const verificationExpiresAt = locationState?.verificationExpiresAt;
  const verificationValidityDays = locationState?.verificationValidityDays;

  const formattedExpiryDate = verificationExpiresAt
    ? new Intl.DateTimeFormat("en-CA", {
        year: "numeric",
        month: "long",
        day: "numeric",
      }).format(new Date(verificationExpiresAt))
    : null;

  const getCodeValidityText = (): string => {
    if (isCanadaPost) {
      return formattedExpiryDate
        ? t("ProofingBarcodeCanadaPost.codeValidDaysDynamic", {
            expiryDate: formattedExpiryDate,
            validityDays: verificationValidityDays ?? 30,
          })
        : t("ProofingBarcodeCanadaPost.codeValidDays", {
            validityDays: verificationValidityDays ?? 30,
          });
    }
    // Service Canada
    return formattedExpiryDate
      ? t("ServiceCanadaCentreCode.codeExpiresOn", {
          expiryDate: formattedExpiryDate,
        })
      : t("ServiceCanadaCentreCode.codeValidDays", {
          validityDays: verificationValidityDays ?? 30,
        });
  };

  const handleSignOut = async (event: Event) => {
    event.preventDefault();
    setIsSigningOut(true);

    try {
      const response = await authService.logout();
      if (!response?.data?.redirect_url) {
        window.location.href = "/";
      }
    } catch {
      window.location.href = "/";
    }
  };

  const handlePrintPage = () => {
    window.print();
  };

  const getUpdateButtonLink = () => {
    if (isCanadaPost) {
      return path(PAGES.idvCanadaPostIdDetailsPage, { language, journeyType });
    }
    return path(PAGES.idvServiceCanadaCentreIdDetailsPage, {
      language,
      journeyType,
    });
  };

  const getUpdateButtonState = () => {
    if (isCanadaPost) {
      return {
        document: locationState?.document,
        formData: locationState?.formData,
        proofOfAddressAcknowledged: true,
        proofOfAddress: locationState?.formData?.proofOfAddress,
      };
    }
    return {
      idType: locationState?.idType,
      document: locationState?.document,
      formData: locationState?.formData,
    };
  };

  // Render "Your Information" section
  const inPersonYourInformation = (
    <section
      className={`${providerConfig.sectionClass.replace("code-card", "code-section")}`}
    >
      <GcdsHeading
        tag="h2"
        marginTop="0"
        marginBottom="0"
        className={providerConfig.sectionTitleClass}
      >
        {t(providerConfig.yourInformationHeadingKey)}
      </GcdsHeading>

      {isCanadaPost ? (
        <>
          <GcdsText>
            {t("ProofingBarcodeCanadaPost.yourInformationHint")}
          </GcdsText>

          <div>
            <GcdsText marginBottom="0">
              <strong>{t("ProofingBarcodeCanadaPost.givenName")}</strong>
            </GcdsText>
            <GcdsText marginTop="200" marginBottom="0">
              {givenName}
            </GcdsText>
          </div>

          <div className="separator" style={{ margin: "0" }} />

          <div>
            <GcdsText marginTop="0" marginBottom="0">
              <strong>{t("ProofingBarcodeCanadaPost.lastName")}</strong>
            </GcdsText>
            <GcdsText marginTop="200" marginBottom="0">
              {lastName}
            </GcdsText>
          </div>

          <div className="separator" style={{ margin: "0" }} />

          <div>
            <GcdsText marginTop="0" marginBottom="0">
              <strong>{t("ProofingBarcodeCanadaPost.dateOfBirth")}</strong>
            </GcdsText>
            <GcdsText marginTop="200" marginBottom="0">
              {dateOfBirth}
            </GcdsText>
          </div>

          <div className="separator" style={{ margin: "0" }} />

          <div>
            <GcdsText marginTop="0" marginBottom="0">
              <strong>{t("ProofingBarcodeCanadaPost.idSelected")}</strong>
            </GcdsText>
            <GcdsText marginTop="200" marginBottom="0">
              {idSelected}
            </GcdsText>
          </div>

          <div className="separator" style={{ margin: "0" }} />

          {address && (
            <div>
              <GcdsText marginTop="0" marginBottom="0">
                <strong>{tCommon("Form.address")}</strong>
              </GcdsText>
              <GcdsText marginTop="200" marginBottom="0">
                {address}
              </GcdsText>
            </div>
          )}

          <div className="separator" style={{ margin: "0" }} />

          <div
            className={`canada-post-code-actions ${providerConfig.printHideClass}`}
          >
            <GcdsButton
              buttonRole="secondary"
              type="button"
              onGcdsClick={(event) => {
                event.preventDefault();
                navigate(getUpdateButtonLink(), {
                  state: getUpdateButtonState(),
                });
              }}
            >
              {t("ProofingBarcodeCanadaPost.update")}
            </GcdsButton>

            <GcdsLink
              href="#"
              onClick={(event) => {
                event.preventDefault();
                handlePrintPage();
              }}
            >
              {t("ProofingBarcodeCanadaPost.printPageButton")}
            </GcdsLink>
          </div>

          <GcdsButton
            buttonRole="danger"
            size="small"
            type="button"
            disabled={isSigningOut}
            onGcdsClick={handleSignOut}
            className={`canada-post-small-button ${providerConfig.printHideClass}`}
          >
            {t("ProofingBarcodeCanadaPost.signOut")}
          </GcdsButton>
        </>
      ) : (
        <>
          <GcdsText marginBottom="0">
            {t("ServiceCanadaCentreCode.checkInformationHint")}
          </GcdsText>

          <GcdsGrid columns="1" gap="150">
            {[
              ["firstName", firstName],
              ["lastName", lastName],
              ["dateOfBirth", dateOfBirth],
              ["idSelected", serviceCanadaIdSelectedText],
            ].map(([label, value]) => (
              <div className={providerConfig.detailClass} key={label}>
                <GcdsText marginTop="0" marginBottom="0">
                  <strong>{t(`ServiceCanadaCentreCode.${label}`)}</strong>
                </GcdsText>
                <GcdsText marginTop="200" marginBottom="0">
                  {value}
                </GcdsText>
              </div>
            ))}
          </GcdsGrid>

          <div
            className={`service-canada-code-actions ${providerConfig.printHideClass}`}
          >
            <GcdsButton
              buttonRole="secondary"
              size="small"
              type="button"
              className="service-canada-small-button"
              onGcdsClick={(event) => {
                event.preventDefault();
                navigate(getUpdateButtonLink(), {
                  state: getUpdateButtonState(),
                });
              }}
            >
              {t("ServiceCanadaCentreCode.updateButton")}
            </GcdsButton>
            <GcdsLink
              href="#"
              onClick={(event) => {
                event.preventDefault();
                handlePrintPage();
              }}
            >
              {t("ServiceCanadaCentreCode.printPageButton")}
            </GcdsLink>
          </div>

          <GcdsButton
            buttonRole="danger"
            size="small"
            type="button"
            disabled={isSigningOut}
            onGcdsClick={handleSignOut}
            className={`service-canada-small-button ${providerConfig.printHideClass}`}
          >
            {t("ServiceCanadaCentreCode.signOut")}
          </GcdsButton>
        </>
      )}
    </section>
  );

  // Barcode or Code section
  const inPersonCodeSection = isCanadaPost ? (
    <>
      <BarcodeDisplay
        value={barcodeValue!}
        ariaLabel={t("ProofingBarcodeCanadaPost.barcodeAriaLabel", {
          code: barcodeValue,
        })}
        height={120}
        maxWidth="22.5rem"
        widthScale={0.7}
      />

      <section
        className={`${providerConfig.printShowClass} canada-post-code-notice-bg`}
        aria-labelledby="canada-post-code-label"
      >
        <GcdsIcon
          name="info-circle"
          size="h4"
          aria-hidden="true"
          className="canada-post-code-info-icon"
        />
        <GcdsText id="canada-post-code-label" marginBottom="0">
          <strong>{t(providerConfig.codeLabel)}</strong>
        </GcdsText>
        <GcdsText>
          {getCodeValidityText()} <strong>{email}</strong>
        </GcdsText>
      </section>

      <section
        className={`${providerConfig.sectionClass.replace("code-card", "code-section")}`}
      >
        <GcdsHeading
          marginTop="0"
          marginBottom="0"
          tag="h2"
          className={providerConfig.sectionTitleClass}
        >
          {t(providerConfig.whatToBringHeadingKey)}
        </GcdsHeading>
        <GcdsText>
          <ul>
            <li>{t("ProofingBarcodeCanadaPost.whatToBringCode")}</li>
            <li>
              {t("ProofingBarcodeCanadaPost.whatToBringId", {
                idSelected: idSelected,
              })}
            </li>
            {proofOfAddressRequired && (
              <li>
                {t("ProofingBarcodeCanadaPost.whatToBringProofOfAddress")}
              </li>
            )}
          </ul>
        </GcdsText>

        {proofOfAddressRequired && (
          <div>
            <section
              className="canada-post-code-notice canada-post-warning-notice-bg"
              aria-labelledby="canada-post-code-label"
            >
              <GcdsIcon
                name="warning-triangle"
                size="h4"
                aria-hidden="true"
                className="canada-post-warning-icon"
              />
              <GcdsText id="canada-post-code-label" marginBottom="0">
                <strong>
                  {t("ProofingBarcodeCanadaPost.whatToBringAddress")}
                </strong>
              </GcdsText>
              <GcdsText>
                {t("ProofingBarcodeCanadaPost.whatToBringHint")}
              </GcdsText>
            </section>
            <div style={{ marginTop: "1rem" }} />

            <AcceptableProofOfAddressDocuments
              detailsTitle={t(
                "ProofingBarcodeCanadaPost.listOfProofOfAddressDocuments",
              )}
            />
            <div style={{ marginBottom: "1rem" }} />
          </div>
        )}

        <GcdsButton
          buttonRole="primary"
          type="link"
          size="small"
          href={t(providerConfig.findNearestLink!)}
          target="_blank"
          rel="noreferrer"
          className={providerConfig.printHideClass}
        >
          {t(providerConfig.findNearestButton!)}
        </GcdsButton>
      </section>
    </>
  ) : (
    <>
      <section
        className={providerConfig.printShowClass}
        aria-labelledby="service-canada-code-label"
      >
        <GcdsIcon
          name="info-circle"
          size="h4"
          aria-hidden="true"
          className="service-canada-code-info-icon"
        />
        <GcdsText id="service-canada-code-label" marginBottom="0">
          <strong>{t(providerConfig.codeLabel)}</strong>
        </GcdsText>
        <GcdsHeading
          tag="h2"
          marginBottom="0"
          marginTop="0"
          className={providerConfig.codeValueClass}
        >
          {formattedIdvCode}
        </GcdsHeading>
        <GcdsText marginBottom="0">
          {formattedExpiryDate ? (
            <>
              Code expires <strong>{formattedExpiryDate}</strong> and has been
              emailed to <strong>{email}</strong>.
            </>
          ) : (
            `${getCodeValidityText()} `
          )}
          {!formattedExpiryDate && <strong>{email}</strong>}
          {!formattedExpiryDate && "."}
        </GcdsText>
      </section>

      <section
        className={`${providerConfig.sectionClass.replace("code-card", "code-section")}`}
      >
        <GcdsHeading
          tag="h2"
          marginTop="0"
          className={providerConfig.sectionTitleClass}
        >
          {t(providerConfig.whatToBringHeadingKey)}
        </GcdsHeading>
        <GcdsText marginBottom="0">
          <ul>
            <li>{t("ServiceCanadaCentreCode.whatToBringCode")}</li>
            <li>
              {t("ServiceCanadaCentreCode.whatToBringId", {
                idSelected: serviceCanadaIdSelectedText,
              })}
            </li>
          </ul>
        </GcdsText>
        <GcdsButton
          buttonRole="primary"
          type="link"
          size="small"
          href="https://offices.service.canada.ca/en"
          target="_blank"
          rel="noreferrer"
          className={providerConfig.printHideClass}
        >
          {t(providerConfig.findNearestButton!)}
        </GcdsButton>
      </section>
    </>
  );

  return (
    <GcdsContainer role="main" className={providerConfig.containerClass}>
      <section className={providerConfig.sectionClass}>
        <div className={providerConfig.contentClass}>
          <div className={providerConfig.printBannerClass}>
            <img
              src={governmentBannerImage}
              alt={t(
                isCanadaPost
                  ? "ProofingBarcodeCanadaPost.printBannerAlt"
                  : "ServiceCanadaCentreCode.printBannerAlt",
              )}
              className={providerConfig.printBannerImageClass}
            />
          </div>

          <GcdsHeading tag="h1" marginBottom={"0"}>
            {t(providerConfig.headingKey)}
          </GcdsHeading>

          {inPersonCodeSection}
          {inPersonYourInformation}
        </div>
      </section>
    </GcdsContainer>
  );
}
