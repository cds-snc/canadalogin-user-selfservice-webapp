import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import {
  GcdsButton,
  GcdsContainer,
  GcdsGrid,
  GcdsHeading,
  GcdsText,
} from "@gcds-core/components-react";

import AccessibleNotice from "../../components/InfoBlocks/AccessibleNotice";

import { DEV_ONLY_FEATURE, PAGES } from "../../utils/constants";
import { useRelyingPartyInfo } from "../../hooks/useRelyingPartyInfo";
import ProvenInformationCard from "./ProvenInformationCard";
import { path } from "../../utils/routeHelpers";
import {
  identityVerificationApi,
  type IdentityVerificationClaimsResponse,
} from "../../features/IDV/api/identityVerificationApi";
import VerifiedBadge from "../../components/Badges/VerifiedBadge";
import { mockIdentityClaims } from "./data/mockIdentityClaims";

type VerificationMethod =
  "bluink" | "provincial" | "canada_post" | "service_canada";

export default function ConfirmIdentityDetails() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const isMockProofing = state?.mockProofing === true;
  const verificationMethodFromState =
    (state?.verificationMethod as VerificationMethod | null) || "bluink";
  const provinceFromState = state?.province as "BC" | "AB" | "QC" | undefined;

  // Try to get method from state first, then localStorage, then default to bluink
  const [verificationMethod, setVerificationMethod] =
    useState<VerificationMethod>(verificationMethodFromState);
  const [province, setProvince] = useState<"BC" | "AB" | "QC" | undefined>(
    provinceFromState,
  );

  useEffect(() => {
    // Store method in localStorage when it's available
    if (verificationMethodFromState !== "bluink" || state?.verificationMethod) {
      localStorage.setItem(
        "lastVerificationMethod",
        verificationMethodFromState,
      );
      if (provinceFromState) {
        localStorage.setItem("lastVerificationProvince", provinceFromState);
      }
    }
  }, [
    verificationMethodFromState,
    state?.verificationMethod,
    provinceFromState,
  ]);

  useEffect(() => {
    // If we don't have method from state, try to get it from localStorage
    if (!state?.verificationMethod && !isMockProofing) {
      const storedMethod = localStorage.getItem("lastVerificationMethod");
      if (storedMethod) {
        setVerificationMethod(storedMethod as VerificationMethod);
      }
      const storedProvince = localStorage.getItem("lastVerificationProvince");
      if (storedProvince) {
        setProvince(storedProvince as "BC" | "AB" | "QC");
      }
    }
  }, [state?.verificationMethod, isMockProofing]);

  const { t, i18n } = useTranslation(["idv", "profile"]);
  const { language, journeyType } = useParams();
  const { hasRelyingParty } = useRelyingPartyInfo();

  const [_identityVerificationClaims, setIdentityVerificationClaims] =
    useState<IdentityVerificationClaimsResponse>();

  useEffect(() => {
    if (!DEV_ONLY_FEATURE) {
      return;
    }

    if (isMockProofing && state?.mockIdentityClaims) {
      setIdentityVerificationClaims(state.mockIdentityClaims);
      return;
    }

    if (isMockProofing) {
      return;
    }

    if (isMockProofing && state?.mockIdentityClaims) {
      setIdentityVerificationClaims(state.mockIdentityClaims);
      return;
    }

    if (isMockProofing) {
      return;
    }

    if (isMockProofing && state?.mockIdentityClaims) {
      setIdentityVerificationClaims(state.mockIdentityClaims);
      return;
    }

    if (isMockProofing) {
      return;
    }

    if (isMockProofing && state?.mockIdentityClaims) {
      setIdentityVerificationClaims(state.mockIdentityClaims);
      return;
    }

    if (isMockProofing) {
      return;
    }

    if (isMockProofing && state?.mockIdentityClaims) {
      setIdentityVerificationClaims(state.mockIdentityClaims);
      return;
    }

    if (isMockProofing) {
      return;
    }

    if (isMockProofing && state?.mockIdentityClaims) {
      setIdentityVerificationClaims(state.mockIdentityClaims);
      return;
    }

    if (isMockProofing) {
      return;
    }

    if (isMockProofing && state?.mockIdentityClaims) {
      setIdentityVerificationClaims(state.mockIdentityClaims);
      return;
    }

    if (isMockProofing) {
      return;
    }

    if (isMockProofing && state?.mockIdentityClaims) {
      setIdentityVerificationClaims(state.mockIdentityClaims);
      return;
    }

    if (isMockProofing) {
      return;
    }

    if (isMockProofing && state?.mockIdentityClaims) {
      setIdentityVerificationClaims(state.mockIdentityClaims);
      return;
    }

    if (isMockProofing) {
      return;
    }

    if (isMockProofing && state?.mockIdentityClaims) {
      setIdentityVerificationClaims(state.mockIdentityClaims);
      return;
    }

    if (isMockProofing) {
      return;
    }

    if (isMockProofing && state?.mockIdentityClaims) {
      setIdentityVerificationClaims(state.mockIdentityClaims);
      return;
    }

    if (isMockProofing) {
      return;
    }

    if (isMockProofing && state?.mockIdentityClaims) {
      setIdentityVerificationClaims(state.mockIdentityClaims);
      return;
    }

    if (isMockProofing) {
      return;
    }

    void identityVerificationApi
      .getClaims()
      .then(setIdentityVerificationClaims)
      .catch(() => undefined);
  }, [isMockProofing, state?.mockIdentityClaims]);

  const dataTransparencyPage = path(PAGES.dataTransparencyPage, {
    language,
    journeyType,
  });

  const dataTransparencyPage = path(PAGES.dataTransparencyPage, {
    language,
    journeyType,
  });

  const dataTransparencyPage = path(PAGES.dataTransparencyPage, {
    language,
    journeyType,
  });

  const dataTransparencyPage = path(PAGES.dataTransparencyPage, {
    language,
    journeyType,
  });

  const successNoticeTitleKey = hasRelyingParty
    ? "ConfirmIdentityDetails.successNoticeTitle"
    : "ConfirmIdentityDetails.successNoticeTitleWithoutRp";
  const successNoticeDescriptionKey = hasRelyingParty
    ? "ConfirmIdentityDetails.successNoticeDescription"
    : "ConfirmIdentityDetails.successNoticeDescriptionWithoutRp";

  const getMethodDisplayName = (method: VerificationMethod | null): string => {
    switch (method) {
      case "bluink":
        return t("IDVInProgress.methodBluink", "Self-photo and ID check verification");
      case "provincial":
        return t("IDVInProgress.methodProvincial", "Provincial verification");
      case "canada_post":
        return t("IDVInProgress.methodCanadaPost", "Canada Post verification");
      case "service_canada":
        return t(
          "IDVInProgress.methodServiceCanada",
          "Service Canada Centre verification",
        );
      default:
        return t("IDVInProgress.methodUnknown", "Identity verification");
    }
  };

  const handleContinue = async () => {
    navigate(
      dataTransparencyPage,
      isMockProofing ? { state: { mockProofing: true } } : undefined,
    );
  };

  if (!DEV_ONLY_FEATURE) {
    return null;
  }

  const reviewClaims = mockIdentityClaims;
  const verifiedClaims =
    reviewClaims?.status === "verified"
      ? reviewClaims.verified_claims
      : undefined;
  const verificationTime = verifiedClaims?.verification?.time;
  const provenDate = verificationTime
    ? new Intl.DateTimeFormat(i18n.language, {
        year: "numeric",
        month: "long",
        day: "numeric",
      }).format(new Date(verificationTime))
    : undefined;

  return (
    <GcdsContainer role="main">
      <GcdsGrid columns="1" gap="450">
        <GcdsContainer>
          <AccessibleNotice
            noticeRole="success"
            noticeTitleTag="h2"
            noticeTitle={t(successNoticeTitleKey)}
          >
            <GcdsText>
              {t(successNoticeDescriptionKey).replace(
                "[proofing method]",
                verificationMethod
                  ? getMethodDisplayName(verificationMethod)
                  : "[proofing method]",
              )}
            </GcdsText>
          </AccessibleNotice>
        </GcdsContainer>

        <GcdsContainer>
          <GcdsHeading tag="h1" marginTop="0">
            {t("ConfirmIdentityDetails.pageTitle")}
          </GcdsHeading>

          <GcdsText>{t("ConfirmIdentityDetails.description")}</GcdsText>

          {verifiedClaims && (
            <GcdsContainer>
              <GcdsGrid columns="1fr auto" className="gridInline">
                <GcdsHeading tag="h2" marginTop="0">
                  {t("profile:ProfileHome.provenInformation")}
                </GcdsHeading>
                {provenDate && (
                  <VerifiedBadge
                    text={`${t("profile:ProfileHome.verified")} ${provenDate}`}
                  />
                )}
              </GcdsGrid>
              <ProvenInformationCard
                claims={verifiedClaims}
                sourceDisplay={reviewClaims?.source_display}
                verificationMethod={verificationMethod}
                province={province}
              />
            </GcdsContainer>
          )}

          <GcdsButton
            type="button"
            onGcdsClick={(event) => {
              event.preventDefault();
              void handleContinue();
            }}
          >
            {t("ConfirmIdentityDetails.confirmAndContinue")}
          </GcdsButton>
        </GcdsContainer>
      </GcdsGrid>
    </GcdsContainer>
  );
}
