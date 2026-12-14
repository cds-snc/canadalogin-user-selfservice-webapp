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
import parsePhoneNumberFromString from "libphonenumber-js";
import {
  getGcAccountDirectoryLink,
  getParticipatingServicesLink,
} from "../../../utils/externalLinks";
import SubmitButton from "../../../components/Layout/SubmitButton";
import type { ContactPhoneSuccessProps } from "../../../types/contactPhoneNumber";

export default function SuccessfullyUpdated({
  onNext,
  onCancel,
  phoneFormData,
  isMainLandmark = true,
}: ContactPhoneSuccessProps) {
  const { language = "en" } = useParams<{ language: string }>();
  const routeLanguage = language === "fr" ? "fr" : "en";
  const gcAccountDirectoryLink = getGcAccountDirectoryLink(routeLanguage);
  const participatingServicesLink = getParticipatingServicesLink(routeLanguage);
  const { t } = useTranslation("phone");

  const displayPhoneNumber = (() => {
    const fallbackNumber =
      phoneFormData?.formattedPhoneNumber || phoneFormData?.phoneNumber || "";
    const sourceNumber = phoneFormData?.phoneNumber || fallbackNumber;

    if (!sourceNumber) {
      return "";
    }

    try {
      const parsedPhoneNumber = parsePhoneNumberFromString(sourceNumber);

      if (parsedPhoneNumber) {
        if (parsedPhoneNumber.countryCallingCode === "1") {
          return `+1 ${parsedPhoneNumber.formatNational()}`;
        }

        return parsedPhoneNumber.formatInternational();
      }
    } catch {
      // Fall back to previously captured formatted value.
    }

    return fallbackNumber;
  })();

  const onSubmitClick = (event: CustomEvent<string | void>) => {
    event.preventDefault();
    void onNext();
  };

  return (
    <GcdsContainer role={isMainLandmark ? "main" : undefined}>
      <GcdsGrid columns="1" gap="300">
        <AccessibleNotice
          noticeRole="success"
          noticeTitleTag="h2"
          noticeTitle={t("SuccessfullyUpdatedContactPhoneNumber.successTitle")}
          focusOnMount
        >
          <GcdsText>
            {t("SuccessfullyUpdatedContactPhoneNumber.phoneUpdatedTo")}{" "}
            <strong>{displayPhoneNumber}</strong>.
          </GcdsText>
        </AccessibleNotice>

        <GcdsHeading marginBottom="150" tag="h1" tabIndex={-1}>
          {t("SuccessfullyUpdatedContactPhoneNumber.updateOtherPlaces")}
        </GcdsHeading>

        <GcdsText marginTop="0" marginBottom="0">
          <strong>
            {t("SuccessfullyUpdatedContactPhoneNumber.onlyConnectedServices")}
          </strong>
        </GcdsText>

        <GcdsText>
          {t("SuccessfullyUpdatedContactPhoneNumber.notConnectedNotice")}
        </GcdsText>
        <GcdsText>
          {t("SuccessfullyUpdatedContactPhoneNumber.searchOtherAccounts")}{" "}
          <GcdsLink
            href={gcAccountDirectoryLink}
            target="_blank"
            style={{ textDecoration: "underline" }}
          >
            {t("SuccessfullyUpdatedContactPhoneNumber.gcAccountDirectory")}
          </GcdsLink>
        </GcdsText>

        <AccessibleNotice
          noticeRole="warning"
          noticeTitleTag="h2"
          noticeTitle={t(
            "SuccessfullyUpdatedContactPhoneNumber.syncNoticeTitle",
          )}
        >
          <GcdsText>
            {t("SuccessfullyUpdatedContactPhoneNumber.syncNoticeDescription")}
          </GcdsText>
          <GcdsText>
            {t("SuccessfullyUpdatedContactPhoneNumber.servicesLinkLead")}{" "}
            <GcdsLink
              href={participatingServicesLink}
              target="_blank"
              style={{ textDecoration: "underline" }}
            >
              {t("SuccessfullyUpdatedContactPhoneNumber.servicesLinkText")}
            </GcdsLink>{" "}
            {t("SuccessfullyUpdatedContactPhoneNumber.servicesLinkSuffix")}
          </GcdsText>
        </AccessibleNotice>

        <GcdsGrid columns="max-content max-content" gap="200">
          <SubmitButton
            style={{ width: "fit-content" }}
            onGcdsClick={onSubmitClick}
            currentLang={routeLanguage}
          >
            {t("SuccessfullyUpdatedContactPhoneNumber.backToProfile")}
          </SubmitButton>

          <GcdsButton
            buttonRole="secondary"
            style={{ width: "fit-content" }}
            onGcdsClick={(event: Event) => {
              event.preventDefault();
              void onCancel();
            }}
          >
            {t("SuccessfullyUpdatedContactPhoneNumber.signOut")}
          </GcdsButton>
        </GcdsGrid>
      </GcdsGrid>
    </GcdsContainer>
  );
}
