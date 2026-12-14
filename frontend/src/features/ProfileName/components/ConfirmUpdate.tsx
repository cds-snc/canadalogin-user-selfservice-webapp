import { useEffect } from "react";
import { useParams } from "react-router";
import {
  GcdsButton,
  GcdsContainer,
  GcdsErrorMessage,
  GcdsGrid,
  GcdsHeading,
  GcdsText,
} from "@gcds-core/components-react";

import AccessibleNotice from "../../../components/InfoBlocks/AccessibleNotice";

import { useTranslation, Trans } from "react-i18next";

import Loader from "../../../components/Layout/Loading";
import SubmitButton from "../../../components/Layout/SubmitButton";
import type { ProfileNameConfirmProps } from "../../../types/profileName";

function ErrorMessage({ errorMessage }: { errorMessage?: string }) {
  return errorMessage ? (
    <GcdsErrorMessage messageId="message-props">
      {errorMessage}
    </GcdsErrorMessage>
  ) : null;
}

export default function ConfirmUpdate({
  nameFormData,
  onConfirm,
  onCancel,
  errorMessage,
  localLoading,
  isMainLandmark = true,
}: ProfileNameConfirmProps) {
  useEffect(() => {
    document.getElementById("profile-name-confirmation-heading")?.focus();
  }, []);

  const { language = "en" } = useParams<{ language: string }>();
  const routeLanguage = language === "fr" ? "fr" : "en";

  const { t } = useTranslation(["profile", "security"]);

  const formattedName = nameFormData?.formatted;

  const onSubmitHandler = (event: Event | CustomEvent<string | void>) => {
    event.preventDefault();
    void onConfirm();
  };

  if (!formattedName) {
    return null;
  }

  return localLoading ? (
    <Loader text={t("OtpSelection.loading", { ns: "security" })} />
  ) : (
    <>
      <ErrorMessage errorMessage={errorMessage} />
      <GcdsContainer role={isMainLandmark ? "main" : undefined}>
        <GcdsGrid columns="1" gap="300">
          <GcdsHeading
            tag="h1"
            id="profile-name-confirmation-heading"
            tabIndex={-1}
          >
            {t("ProfileUpdateNameConfirmUpdate.title")}
          </GcdsHeading>
          <div>
            <GcdsText marginBottom="400">
              {t("ProfileUpdateNameConfirmUpdate.requestedUpdate")}{" "}
              <strong>{formattedName}</strong>.
            </GcdsText>
            <GcdsText marginBottom="0">
              <Trans
                i18nKey="ProfileUpdateNameConfirmUpdate.allServicesNotice"
                ns="profile"
                components={{ bold: <strong /> }}
              />
            </GcdsText>
          </div>

          <AccessibleNotice
            noticeRole="info"
            noticeTitleTag="h2"
            noticeTitle=" "
          >
            <GcdsText>
              {t("ProfileUpdateNameConfirmUpdate.thisText")}{" "}
              <strong>{t("ProfileUpdateNameConfirmUpdate.doesNot")}</strong>{" "}
              {t("ProfileUpdateNameConfirmUpdate.legallyChangeName")}
            </GcdsText>
          </AccessibleNotice>
          <GcdsGrid columns="max-content max-content" gap="200">
            <SubmitButton
              onGcdsClick={onSubmitHandler}
              currentLang={routeLanguage}
            >
              {t("ProfileUpdateNameConfirmUpdate.confirmButton")}
            </SubmitButton>
            <GcdsButton
              buttonRole="secondary"
              onGcdsClick={(event: Event) => {
                event.preventDefault();
                void onCancel();
              }}
            >
              {t("ProfileUpdateNameConfirmUpdate.cancelButton")}
            </GcdsButton>
          </GcdsGrid>
        </GcdsGrid>
      </GcdsContainer>
    </>
  );
}
