import { useParams } from "react-router";
import {
  GcdsButton,
  GcdsContainer,
  GcdsGrid,
  GcdsHeading,
  GcdsLink,
  GcdsText,
} from "@gcds-core/components-react";

import AccessibleNotice from "../../../components/InfoBlocks/AccessibleNotice";

import { useTranslation } from "react-i18next";
import {
  getGcAccountDirectoryLink,
  getParticipatingServicesLink,
} from "../../../utils/externalLinks";
import { useUser } from "../../../components/Providers/useUser";
import { authService } from "../../../services/authService";
import { userProfileDispatch } from "../../../utils/userProfileDispatch";
import SubmitButton from "../../../components/Layout/SubmitButton";
import type { ProfileNameSuccessProps } from "../../../types/profileName";
import type {
  AuthServiceResponse,
  LogoutResponseData,
} from "../../../types/services";

export default function SuccessfullyUpdated({
  nameFormData,
  onBackToProfile,
  isMainLandmark = true,
}: ProfileNameSuccessProps) {
  const { language = "en" } = useParams<{ language: string }>();
  const routeLanguage = language === "fr" ? "fr" : "en";
  const gcAccountDirectoryLink = getGcAccountDirectoryLink(routeLanguage);
  const participatingServicesLink = getParticipatingServicesLink(routeLanguage);

  const { dispatch } = useUser();
  const { t } = useTranslation("profile");

  const { setLoading } = userProfileDispatch(dispatch);
  const username = nameFormData?.formatted || "";

  const handleSignout = async (event: Event) => {
    event.preventDefault();
    setLoading(true, t("ProfileUpdateNameSuccess.signingOut"));

    try {
      const response = (await authService.logout()) as
        AuthServiceResponse<LogoutResponseData> | undefined;
      const redirectUrl = response?.data?.redirect_url || null;

      if (redirectUrl) {
        return;
      }

      window.location.href = "/";
    } catch (error) {
      console.error("Logout failed:", error);
      setLoading(true, t("ProfileUpdateNameSuccess.signOutFailed"));
      setTimeout(() => {
        window.location.href = "/";
      }, 2000);
    }
  };

  const onSubmitHandler = (event: Event | CustomEvent<string | void>) => {
    event.preventDefault();
    void onBackToProfile();
  };

  return (
    <GcdsContainer role={isMainLandmark ? "main" : undefined}>
      <GcdsGrid columns="1" gap="300">
        <AccessibleNotice
          noticeRole="success"
          noticeTitleTag="h2"
          noticeTitle={t("ProfileUpdateNameSuccess.successTitle")}
          focusOnMount
        >
          <GcdsText>
            {t("ProfileUpdateNameSuccess.nameUpdatedTo")}{" "}
            <strong>{username}</strong>
          </GcdsText>
        </AccessibleNotice>

        <GcdsHeading tag="h1" tabIndex={-1}>
          {t("ProfileUpdateNameSuccess.updateOtherPlaces")}
        </GcdsHeading>

        <GcdsText>
          <strong>{t("ProfileUpdateNameSuccess.onlyConnectedServices")}</strong>
        </GcdsText>
        <GcdsText>{t("ProfileUpdateNameSuccess.notConnectedNotice")}</GcdsText>
        <GcdsText>
          {t("ProfileUpdateNameSuccess.searchOtherAccounts")}{" "}
          <GcdsLink
            href={gcAccountDirectoryLink}
            target="_blank"
            style={{ textDecoration: "underline" }}
          >
            {t("ProfileUpdateNameSuccess.gcAccountDirectory")}
          </GcdsLink>
          .
        </GcdsText>

        <AccessibleNotice
          noticeRole="warning"
          noticeTitleTag="h2"
          noticeTitle={t("ProfileUpdateNameSuccess.syncNoticeTitle")}
        >
          <GcdsText>
            {t("ProfileUpdateNameSuccess.syncNoticeDescription")}
          </GcdsText>
          <GcdsText>
            {t("ProfileUpdateNameSuccess.servicesLinkLead")}{" "}
            <GcdsLink
              href={participatingServicesLink}
              target="_blank"
              style={{ textDecoration: "underline" }}
            >
              {t("ProfileUpdateNameSuccess.servicesLinkText")}
            </GcdsLink>{" "}
            {t("ProfileUpdateNameSuccess.servicesLinkSuffix")}
          </GcdsText>
        </AccessibleNotice>

        <GcdsGrid columns="max-content max-content" gap="200">
          <SubmitButton
            currentLang={routeLanguage}
            style={{ width: "fit-content" }}
            onGcdsClick={onSubmitHandler}
          >
            {t("ProfileUpdateNameSuccess.backToProfile")}
          </SubmitButton>
          <GcdsButton
            buttonRole="secondary"
            style={{ width: "fit-content" }}
            onGcdsClick={handleSignout}
          >
            {t("ProfileUpdateNameSuccess.signOut")}
          </GcdsButton>
        </GcdsGrid>
      </GcdsGrid>
    </GcdsContainer>
  );
}
