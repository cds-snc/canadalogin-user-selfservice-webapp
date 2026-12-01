import {
  GcdsButton,
  GcdsContainer,
  GcdsGrid,
  GcdsHeading,
  GcdsIcon,
  GcdsLink,
  GcdsText,
} from "@gcds-core/components-react";

import { useState } from "react";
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

export default function InPersonVerificationProviderCodePage({
  provider,
}: InPersonVerificationProviderCodePageProps) {
  const { t } = useTranslation("idv");
  const { state } = useUser();
  const { language, journeyType } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [isSigningOut, setIsSigningOut] = useState(false);

  const config = useProviderConfig(provider, language ?? "en", journeyType ?? "");
  const isCanadaPost = provider === "canada_post";

  const locationState =
    (location.state as InPersonVerificationProviderCodePageState | null) ?? null;

  const idvCode = locationState?.idvCode ?? null;
  const email = state?.userProfile?.userName ?? "";

  // Check required state
  if (!idvCode) {
    return <Navigate to={config.listPage} replace />;
  }

  // Canada Post specific processing
  const barcodeValue = isCanadaPost ? idvCode : undefined;
  const canadaPostGivenName = isCanadaPost
    ? locationState?.givenName?.trim() || "--"
    : "";
  const proofOfAddressRequired = isCanadaPost
    ? locationState?.proofOfAddressRequired === true
    : false;
  const rawIdSelected = isCanadaPost
    ? locationState?.idSelected?.trim() || ""
    : "";
  const canadaPostIdSelected = rawIdSelected
    ? isApprovedDocumentValue(rawIdSelected)
      ? t(`ApprovedDocuments.${rawIdSelected}`)
      : rawIdSelected
    : "--";

  // Service Canada specific processing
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
    : canadaPostGivenName;
  const lastName = locationState?.lastName?.trim() || "--";
  const dateOfBirth = formatDateOfBirthForDisplay(
    locationState?.dateOfBirth?.trim() || "--",
  );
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

  const containerClass = isCanadaPost
    ? "canada-post-idv-code-page"
    : "service-canada-idv-code-page";
  const sectionClass = isCanadaPost
    ? "canada-post-code-card"
    : "service-canada-code-card";
  const contentClass = isCanadaPost
    ? "canada-post-code-content"
    : "service-canada-code-content";
  const printBannerClass = isCanadaPost
    ? "canada-post-print-banner"
    : "service-canada-print-banner";
  const printBannerImageClass = isCanadaPost
    ? "visit-canada-post-print-banner-image"
    : "service-canada-print-banner-image";
  const printHideClass = isCanadaPost
    ? "canada-post-print-hide"
    : "service-canada-print-hide";
  const printShowClass = isCanadaPost
    ? "canada-post-code-notice"
    : "service-canada-code-notice";
  const codeValueClass = isCanadaPost ? "" : "service-canada-code-value";
  const sectionTitleClass = isCanadaPost
    ? "canada-post-code-section-title"
    : "service-canada-code-section-title";
  const detailClass = isCanadaPost ? "" : "service-canada-code-detail";

  if (isCanadaPost) {
    return (
      <GcdsContainer role="main" className={containerClass}>
        <section className={sectionClass}>
          <div className={contentClass}>
            <div className={printBannerClass}>
              <img
                src={governmentBannerImage}
                alt={t("ProofingBarcodeCanadaPost.printBannerAlt")}
                className={printBannerImageClass}
              />
            </div>

            <GcdsHeading tag="h1" marginBottom="0">
              {t("ProofingBarcodeCanadaPost.heading")}
            </GcdsHeading>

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
              className={`${printShowClass} canada-post-code-notice-bg`}
              aria-labelledby="canada-post-code-label"
            >
              <GcdsIcon
                name="info-circle"
                size="h4"
                aria-hidden="true"
                className="canada-post-code-info-icon"
              />
              <GcdsText id="canada-post-code-label" marginBottom="0">
                <strong>{t("ProofingBarcodeCanadaPost.codeLabel")}</strong>
              </GcdsText>
              <GcdsText>
                {getCodeValidityText()} <strong>{email}</strong>
              </GcdsText>
            </section>

            <section className="canada-post-code-section">
              <GcdsHeading
                marginTop="0"
                marginBottom="0"
                tag="h2"
                className={sectionTitleClass}
              >
                {t("ProofingBarcodeCanadaPost.whatToBringHeading")}
              </GcdsHeading>
              <GcdsText>
                <ul>
                  <li>{t("ProofingBarcodeCanadaPost.whatToBringCode")}</li>
                  <li>
                    {t("ProofingBarcodeCanadaPost.whatToBringId", {
                      idSelected: canadaPostIdSelected,
                    })}
                  </li>
                  {proofOfAddressRequired && (
                    <li>
                      {t(
                        "ProofingBarcodeCanadaPost.whatToBringProofOfAddress",
                      )}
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
                href={t("ProofingBarcodeCanadaPost.findNearestPostOfficeLink")}
                target="_blank"
                rel="noreferrer"
                className={printHideClass}
              >
                {t("ProofingBarcodeCanadaPost.findNearestTitle")}
              </GcdsButton>
            </section>

            <section className="canada-post-code-section">
              <GcdsHeading
                tag="h2"
                marginTop="0"
                marginBottom="0"
                className={sectionTitleClass}
              >
                {t("ProofingBarcodeCanadaPost.yourInformationHeading")}
              </GcdsHeading>
              <GcdsText>
                {t("ProofingBarcodeCanadaPost.yourInformationHint")}
              </GcdsText>

              <div>
                <GcdsText marginBottom="0">
                  <strong>{t("ProofingBarcodeCanadaPost.givenName")}</strong>
                </GcdsText>
                <GcdsText marginTop="200" marginBottom="0">
                  {canadaPostGivenName}
                </GcdsText>
              </div>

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
                  {canadaPostIdSelected}
                </GcdsText>
              </div>

              <div className="separator" style={{ margin: "0" }} />

              <div className={`canada-post-code-actions ${printHideClass}`}>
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
                className={`canada-post-small-button ${printHideClass}`}
              >
                {t("ProofingBarcodeCanadaPost.signOut")}
              </GcdsButton>
            </section>
          </div>
        </section>
      </GcdsContainer>
    );
  }

  // Service Canada
  return (
    <GcdsContainer role="main" className={containerClass}>
      <section className={sectionClass}>
        <div className={contentClass}>
          <div className={printBannerClass}>
            <img
              src={governmentBannerImage}
              alt={t("ServiceCanadaCentreCode.printBannerAlt")}
              className={printBannerImageClass}
            />
          </div>

          <GcdsHeading
            tag="h1"
            marginTop="0"
            className={codeValueClass ? `${codeValueClass}-title` : ""}
          >
            {t("ServiceCanadaCentreCode.heading")}
          </GcdsHeading>

          <section
            className={printShowClass}
            aria-labelledby="service-canada-code-label"
          >
            <GcdsIcon
              name="info-circle"
              size="h4"
              aria-hidden="true"
              className="service-canada-code-info-icon"
            />
            <GcdsText id="service-canada-code-label" marginBottom="0">
              <strong>{t("ServiceCanadaCentreCode.codeLabel")}</strong>
            </GcdsText>
            <GcdsHeading
              tag="h2"
              marginBottom="0"
              marginTop="0"
              className={codeValueClass}
            >
              {formattedIdvCode}
            </GcdsHeading>
            <GcdsText marginBottom="0">
              {formattedExpiryDate ? (
                <>
                  Code expires <strong>{formattedExpiryDate}</strong> and has
                  been emailed to <strong>{email}</strong>.
                </>
              ) : (
                `${getCodeValidityText()} `
              )}
              {!formattedExpiryDate && <strong>{email}</strong>}
              {!formattedExpiryDate && "."}
            </GcdsText>
          </section>

          <section className="service-canada-code-section">
            <GcdsHeading
              tag="h2"
              marginTop="0"
              className={sectionTitleClass}
            >
              {t("ServiceCanadaCentreCode.whatToBringHeading")}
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
              className={printHideClass}
            >
              {t("ServiceCanadaCentreCode.findCentreButton")}
            </GcdsButton>
          </section>

          <section className="service-canada-code-section">
            <GcdsHeading
              tag="h2"
              marginTop="0"
              marginBottom="0"
              className={sectionTitleClass}
            >
              {t("ServiceCanadaCentreCode.yourInformationHeading")}
            </GcdsHeading>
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
                <div className={detailClass} key={label}>
                  <GcdsText marginTop="0" marginBottom="0">
                    <strong>{t(`ServiceCanadaCentreCode.${label}`)}</strong>
                  </GcdsText>
                  <GcdsText marginTop="200" marginBottom="0">
                    {value}
                  </GcdsText>
                </div>
              ))}
            </GcdsGrid>

            <div className={`service-canada-code-actions ${printHideClass}`}>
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
              className={`service-canada-small-button ${printHideClass}`}
            >
              {t("ServiceCanadaCentreCode.signOut")}
            </GcdsButton>
          </section>
        </div>
      </section>
    </GcdsContainer>
  );
}
