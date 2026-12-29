import { useParams } from "react-router";
import { useTranslation } from "react-i18next";
import {
  getGcAccountDirectoryLink,
  getParticipatingServicesLink,
} from "../../utils/externalLinks";
import {
  GcdsContainer,
  GcdsHeading,
  GcdsText,
  GcdsButton,
  GcdsGrid,
  GcdsLink,
} from "@gcds-core/components-react";

import AccessibleNotice from "../../components/InfoBlocks/AccessibleNotice";
import SubmitButton from "../../components/Layout/SubmitButton";

interface EmailUpdateSuccessProps {
  newEmailAddress: string;
  onBackToProfile: () => void | Promise<void>;
  onSignOut: (e: React.MouseEvent) => Promise<void>;
  isMainLandmark?: boolean;
}

export default function EmailUpdateSuccess({
  newEmailAddress,
  onBackToProfile,
  onSignOut,
  isMainLandmark = true,
}: EmailUpdateSuccessProps) {
  const { language = "en" } = useParams<{ language?: string }>();
  const routeLanguage = language === "fr" ? "fr" : "en";
  const gcAccountDirectoryLink = getGcAccountDirectoryLink(routeLanguage);
  const participatingServicesLink = getParticipatingServicesLink(routeLanguage);
  const { t } = useTranslation("email");

  return (
    <GcdsContainer role={isMainLandmark ? "main" : undefined}>
      <GcdsGrid columns="1" gap="300">
        <AccessibleNotice
          noticeRole="success"
          noticeTitleTag="h2"
          noticeTitle={t("EmailUpdateSuccess.successTitle")}
          focusOnMount
          lang={language}
        >
          <GcdsText>
            {t("EmailUpdateSuccess.emailUpdatedTo")}{" "}
            <strong>{newEmailAddress}</strong>.
          </GcdsText>
        </AccessibleNotice>

        <GcdsHeading
          tag="h1"
          tabIndex={-1}
          lang={language}
          marginBottom="300"
          marginTop="400"
        >
          {t("EmailUpdateSuccess.updateOtherPlaces")}
        </GcdsHeading>

        <GcdsText marginBottom="300" lang={language}>
          <strong>{t("EmailUpdateSuccess.onlyConnectedServices")}</strong>
        </GcdsText>

        <GcdsText marginBottom="300" lang={language}>
          {t("EmailUpdateSuccess.notConnectedNotice")}
        </GcdsText>

        <GcdsText marginBottom="300" lang={language}>
          {t("EmailUpdateSuccess.searchOtherAccounts")}{" "}
          <GcdsLink
            href={gcAccountDirectoryLink}
            target="_blank"
            style={{ textDecoration: "underline" }}
          >
            {t("EmailUpdateSuccess.gcAccountDirectory")}
          </GcdsLink>
          {t("EmailUpdateSuccess.period")}
        </GcdsText>

        <AccessibleNotice
          noticeRole="warning"
          noticeTitleTag="h2"
          noticeTitle={t("EmailUpdateSuccess.syncNoticeTitle")}
          lang={language}
        >
          <GcdsText>{t("EmailUpdateSuccess.syncNoticeDescription")}</GcdsText>
          <GcdsText>
            {t("EmailUpdateSuccess.servicesLinkLead")}{" "}
            <GcdsLink
              href={participatingServicesLink}
              target="_blank"
              style={{ textDecoration: "underline" }}
            >
              {t("EmailUpdateSuccess.servicesLinkText")}
            </GcdsLink>
            {t("EmailUpdateSuccess.servicesLinkSuffix")}
          </GcdsText>
        </AccessibleNotice>

        <GcdsGrid columns="max-content max-content" gap="200">
          <SubmitButton
            currentLang={language}
            style={{ width: "fit-content" }}
            onClick={onBackToProfile}
          >
            {t("EmailUpdateSuccess.backToProfile")}
          </SubmitButton>
          <GcdsButton
            buttonRole="secondary"
            onClick={onSignOut}
            style={{ width: "fit-content" }}
          >
            {t("EmailUpdateSuccess.signOut")}
          </GcdsButton>
        </GcdsGrid>
      </GcdsGrid>
    </GcdsContainer>
  );
}
