import {
  GcdsButton,
  GcdsContainer,
  GcdsDetails,
  GcdsGrid,
  GcdsHeading,
  GcdsText,
} from "@gcds-core/components-react";

import AccessibleNotice from "../../../../components/InfoBlocks/AccessibleNotice";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router";
import { useRelyingPartyInfo } from "../../../../hooks/useRelyingPartyInfo";
import {
  identityVerificationApi,
  type IdentityVerificationClaimsResponse,
} from "../../api/identityVerificationApi";
import { inPersonIdentityVerificationApi } from "../../api/inPersonIdentityVerificationApi";
import { PAGES } from "../../../../utils/constants";
import { path } from "../../../../utils/routeHelpers";

type InPersonVerificationProvider = "canada_post" | "service_canada";

type InPersonProofingInProgressLocationState = {
  claims?: IdentityVerificationClaimsResponse;
};

const isInPersonVerificationProvider = (
  provider: string | null | undefined,
): provider is InPersonVerificationProvider =>
  provider === "canada_post" || provider === "service_canada";

const formatDisplayDate = (value: Date | string, locale: string = "en-CA") =>
  new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(typeof value === "string" ? new Date(value) : value);

export default function InPersonProofingInProgress() {
  const { t, i18n } = useTranslation("idv");
  const { language, journeyType } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const storedClaims = (
    location.state as InPersonProofingInProgressLocationState | null
  )?.claims;
  const [sendEmailDate, setSendEmailDate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isResending, setIsResending] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);
  const [verificationProvider, setVerificationProvider] =
    useState<InPersonVerificationProvider | null>(null);
  const [isCheckingCase, setIsCheckingCase] = useState(true);
  const [caseCheckError, setCaseCheckError] = useState(false);

  const { relyingPartyName: rpName, hasRelyingParty } = useRelyingPartyInfo();

  const startIdentityProofingPage = path(PAGES.idvStartIdentityProofingPage, {
    language,
    journeyType,
  });

  useEffect(() => {
    let isCurrent = true;

    const checkCurrentCase = async () => {
      try {
        const claims =
          storedClaims ?? (await identityVerificationApi.getClaims());

        if (!isCurrent) {
          return;
        }

        const hasActiveCase =
          claims?.status === "pending" || claims?.status === "in_progress";

        if (
          hasActiveCase &&
          isInPersonVerificationProvider(claims?.verification_provider)
        ) {
          setVerificationProvider(claims.verification_provider);
        } else {
          navigate(startIdentityProofingPage, { replace: true });
        }
      } catch {
        if (isCurrent) {
          setCaseCheckError(true);
        }
      } finally {
        if (isCurrent) {
          setIsCheckingCase(false);
        }
      }
    };

    void checkCurrentCase();

    return () => {
      isCurrent = false;
    };
  }, [navigate, startIdentityProofingPage, storedClaims]);

  useEffect(() => {
    if (!verificationProvider) {
      return;
    }

    const fetchLastEmailSentDate = async () => {
      const response =
        await inPersonIdentityVerificationApi.getLastEmailSentDate();

      if (!response?.success || !response?.lastEmailSent) {
        return;
      }

      const parsedDate = new Date(response.lastEmailSent);
      if (!Number.isNaN(parsedDate.getTime())) {
        setSendEmailDate(formatDisplayDate(parsedDate, i18n.language));
      }
    };

    void fetchLastEmailSentDate();
  }, [i18n.language, verificationProvider]);

  const handleResetMethod = () => {
    navigate(startIdentityProofingPage);
  };

  if (isCheckingCase || !verificationProvider) {
    if (caseCheckError) {
      return (
        <GcdsContainer role="main">
          <AccessibleNotice
            noticeRole="danger"
            noticeTitleTag="h2"
            noticeTitle={t("InPersonProofingInProgress.caseCheckErrorTitle")}
          >
            <GcdsText>
              {t("InPersonProofingInProgress.caseCheckError")}
            </GcdsText>
          </AccessibleNotice>
        </GcdsContainer>
      );
    }

    return null;
  }

  const handleResendEmail = async () => {
    setError(null);
    setResendSuccess(false);
    setIsResending(true);

    try {
      const response =
        await inPersonIdentityVerificationApi.resendInPersonVerificationEmail();

      if (!response?.success) {
        setError(t("InPersonProofingInProgress.resendEmailError"));
        setIsResending(false);
        return;
      }

      const sentAt = response.data?.sentAt;
      const parsedSentAt = sentAt ? new Date(sentAt) : null;

      if (parsedSentAt && !Number.isNaN(parsedSentAt.getTime())) {
        setSendEmailDate(formatDisplayDate(parsedSentAt, i18n.language));
        setResendSuccess(true);
      }
    } catch {
      setError(t("InPersonProofingInProgress.resendEmailError"));
    } finally {
      setIsResending(false);
    }
  };

  const providerName = t(
    verificationProvider === "canada_post"
      ? "InPersonProofingInProgress.canadaPostProvider"
      : "InPersonProofingInProgress.serviceCanadaProvider",
  );

  return (
    <GcdsContainer role="main">
      <GcdsGrid columns="1" gap="450">
        <GcdsContainer>
          <GcdsHeading tag="h1">
            {hasRelyingParty
              ? t("InPersonProofingInProgress.heading", { rpName })
              : t("InPersonProofingInProgress.headingWithoutRelyingParty")}
          </GcdsHeading>
        </GcdsContainer>

        {error && (
          <AccessibleNotice
            noticeRole="danger"
            noticeTitleTag="h2"
            noticeTitle={t("InPersonProofingInProgress.resendEmailErrorTitle")}
          >
            <GcdsText>{error}</GcdsText>
          </AccessibleNotice>
        )}

        {resendSuccess && (
          <AccessibleNotice
            noticeRole="success"
            noticeTitleTag="h2"
            noticeTitle={t(
              "InPersonProofingInProgress.resendEmailSuccessTitle",
            )}
          >
            <GcdsText>
              {t("InPersonProofingInProgress.resendEmailSuccess", {
                date: sendEmailDate,
              })}
            </GcdsText>
          </AccessibleNotice>
        )}

        <AccessibleNotice
          noticeRole="warning"
          noticeTitleTag="h2"
          noticeTitle={t("InPersonProofingInProgress.noticeHeading", {
            providerName,
          })}
        >
          <GcdsText>
            {sendEmailDate
              ? t("InPersonProofingInProgress.noticeText", {
                  date: sendEmailDate,
                  providerName,
                })
              : t("InPersonProofingInProgress.noticeTextNoEmail", {
                  providerName,
                })}
          </GcdsText>

          <GcdsText>
            {t("InPersonProofingInProgress.changedMindText", {
              providerName,
            })}
          </GcdsText>
        </AccessibleNotice>
        <GcdsContainer>
          <GcdsDetails
            detailsTitle={t(
              "InPersonProofingInProgress.completedProofingLabel",
            )}
          >
            <GcdsText>
              {t("InPersonProofingInProgress.completedProofingText", {
                providerName,
              })}
            </GcdsText>
          </GcdsDetails>
        </GcdsContainer>
        <GcdsGrid
          columns="1"
          columnsDesktop="max-content max-content"
          gap="200"
        >
          <GcdsButton
            type="button"
            buttonRole="danger"
            onGcdsClick={(event: Event) => {
              event.preventDefault();
              handleResetMethod();
            }}
          >
            {t("InPersonProofingInProgress.resetButton")}
          </GcdsButton>
          <GcdsButton
            type="button"
            buttonRole="secondary"
            disabled={isResending}
            aria-busy={isResending}
            aria-label={
              isResending
                ? t("InPersonProofingInProgress.resendingAriaLabel")
                : t("InPersonProofingInProgress.resendButtonAriaLabel")
            }
            onGcdsClick={(event: Event) => {
              event.preventDefault();
              handleResendEmail();
            }}
          >
            {isResending
              ? t("InPersonProofingInProgress.resendingButton")
              : t("InPersonProofingInProgress.resendButton")}
          </GcdsButton>
        </GcdsGrid>
      </GcdsGrid>
    </GcdsContainer>
  );
}
