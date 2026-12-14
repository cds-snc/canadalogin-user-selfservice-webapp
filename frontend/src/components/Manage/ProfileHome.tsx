import {
  GcdsContainer,
  GcdsHeading,
  GcdsGrid,
  GcdsText,
} from "@gcds-core/components-react";
import { useEffect, useState } from "react";
import { useLocation } from "react-router";

import { useTranslation } from "react-i18next";
import { useUser } from "../Providers/useUser";
import { useIdvFeatureAccess } from "../../hooks/useIdvFeatureAccess";
import ViewContactPhoneNumber from "../../features/ContactPhoneNumber/components/ViewContactPhoneNumber";
import ViewNameCard from "../../features/ProfileName/components/ViewProfileNameCard";
import ViewLanguagePreferences from "../../features/LanguagePreference/components/ViewLanguagePreference";
import ProvenInformationCard from "../../features/IDV/ProvenInformationCard";
import ViewEmailInfo from "../../features/ProfileName/components/ViewEmailInfo";
import CompleteIdentityProofingNotice from "../../features/IDV/components/CompleteIdentityProofingNotice";
import IdentityInfoSuccessNotice from "../../features/IDV/components/IdentityInfoSuccessNotice";
import {
  identityVerificationApi,
  type IdentityVerificationClaimsResponse,
} from "../../features/IDV/api/identityVerificationApi";

type ProfileHomeLocationState = {
  focusPageHeading?: boolean;
  showIDVSuccessNotice?: boolean;
};

export default function ProfileHome() {
  const location = useLocation();
  const { t } = useTranslation("profile");
  const { state } = useUser();
  const idvFeatureEnabled = useIdvFeatureAccess();
  const phoneNumbers = state?.userProfile?.phoneNumbers || [];
  const [identityVerificationClaims, setIdentityVerificationClaims] =
    useState<IdentityVerificationClaimsResponse>();
  const [
    isLoadingIdentityVerificationClaims,
    setIsLoadingIdentityVerificationClaims,
  ] = useState(true);
  const showIDVSuccessNotice = Boolean(
    (location.state as ProfileHomeLocationState | null)?.showIDVSuccessNotice,
  );
  const focusPageHeading = Boolean(
    (location.state as ProfileHomeLocationState | null)?.focusPageHeading,
  );

  useEffect(() => {
    if (focusPageHeading) {
      document.getElementById("profile-home-page-heading")?.focus();
    }
  }, [focusPageHeading]);

  useEffect(() => {
    if (!idvFeatureEnabled) {
      return;
    }

    let isMounted = true;
    setIsLoadingIdentityVerificationClaims(true);

    void identityVerificationApi
      .getClaims()
      .then((claims) => {
        if (isMounted) {
          setIdentityVerificationClaims(claims);
        }
      })
      .catch((error: unknown) => {
        console.error("Unable to fetch identity verification claims:", error);
      })
      .finally(() => {
        if (isMounted) {
          setIsLoadingIdentityVerificationClaims(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [idvFeatureEnabled]);

  const verifiedClaims =
    identityVerificationClaims?.status === "verified"
      ? identityVerificationClaims.verified_claims
      : undefined;

  return (
    <GcdsContainer role="main">
      <GcdsGrid columns="1 auto" gap="300">
        <GcdsHeading
          tag="h1"
          id="profile-home-page-heading"
          tabIndex={-1}
          marginTop="0"
        >
          {t("ProfileHome.title")}
        </GcdsHeading>
        {idvFeatureEnabled && !isLoadingIdentityVerificationClaims && (
          <IdentityInfoSuccessNotice
            showIDVSuccessNotice={showIDVSuccessNotice}
          />
        )}
        {idvFeatureEnabled &&
          !isLoadingIdentityVerificationClaims &&
          !showIDVSuccessNotice &&
          !verifiedClaims && (
            <GcdsContainer className="idvNoticeSpacing">
              <CompleteIdentityProofingNotice
                claims={identityVerificationClaims}
              />
            </GcdsContainer>
          )}
        {idvFeatureEnabled &&
          !isLoadingIdentityVerificationClaims &&
          verifiedClaims && (
            <GcdsContainer>
              <GcdsHeading tag="h2" marginTop="0">
                {t("ProfileHome.provenInformation")}
              </GcdsHeading>

              <ProvenInformationCard
                claims={verifiedClaims}
                sourceDisplay={identityVerificationClaims?.source_display}
                verificationProvider={
                  identityVerificationClaims?.verification_provider
                }
              />
            </GcdsContainer>
          )}
        <GcdsContainer>
          <GcdsHeading tag="h2" marginTop="0">
            {t("ProfileHome.contactInfo")}
          </GcdsHeading>

          <GcdsContainer className="sectionCard">
            <ViewNameCard />
            <div className="separator" />
            <ViewEmailInfo />
            <div className="separator" />
            <ViewContactPhoneNumber phoneNumbers={phoneNumbers} />
          </GcdsContainer>
        </GcdsContainer>
        <GcdsContainer>
          {" "}
          <GcdsHeading tag="h2" marginTop="0">
            {t("ProfileHome.communication")}
          </GcdsHeading>
          <GcdsContainer className="sectionCard">
            <ViewLanguagePreferences />
            <div className="separator" />
            <GcdsHeading tag="h3" marginTop="300">
              {t("ProfileHome.notifications")}
            </GcdsHeading>
            <GcdsText>{t("ProfileHome.notificationDescription")}</GcdsText>
            <GcdsText>{t("ProfileHome.serviceNotifications")}</GcdsText>
          </GcdsContainer>
        </GcdsContainer>
      </GcdsGrid>
    </GcdsContainer>
  );
}
