import {
  GcdsLink,
  GcdsContainer,
  GcdsGrid,
  GcdsHeading,
  GcdsText,
} from "@gcds-core/components-react";

import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { PAGES } from "../../utils/constants";
import { path } from "../../utils/routeHelpers";
import { formatFrenchOrdinalDate } from "../../utils/formatFrenchOrdinalDate";
import { useIdvFeatureAccess } from "../../hooks/useIdvFeatureAccess";
import VerifiedBadge from "../../components/Badges/VerifiedBadge";
import { IDV_JOURNEY_TYPE } from "./constants";
import type { IdentityVerificationClaimsResponse } from "./api/identityVerificationApi";
import { format, parseISO } from "date-fns";
import { enCA, frCA } from "date-fns/locale";

const SOURCE_PROVIDER_NAME_KEYS = {
  bluink: "SourceProviderNames.bluink",
  canada_post: "SourceProviderNames.canadaPost",
  service_canada: "SourceProviderNames.serviceCanada",
  provincial_verification: "SourceProviderNames.provincialVerification",
} as const;

type SourceProvider = keyof typeof SOURCE_PROVIDER_NAME_KEYS;

function isSourceProvider(provider: string): provider is SourceProvider {
  return Object.prototype.hasOwnProperty.call(
    SOURCE_PROVIDER_NAME_KEYS,
    provider,
  );
}

type ProvenInformationCardProps = {
  claims?: NonNullable<IdentityVerificationClaimsResponse["verified_claims"]>;
  sourceDisplay?: IdentityVerificationClaimsResponse["source_display"];
  verificationProvider?: IdentityVerificationClaimsResponse["verification_provider"];
};

export default function ProvenInformationCard({
  claims,
  sourceDisplay,
  verificationProvider,
}: ProvenInformationCardProps) {
  const idvFeatureEnabled = useIdvFeatureAccess();
  const { t, i18n } = useTranslation(["profile", "idv"]);
  const { language } = useParams();
  const name = [claims?.claims?.given_name, claims?.claims?.family_name]
    .filter(Boolean)
    .join(" ");
  const birthdate = claims?.claims?.birthdate;
  const dateOfBirth = birthdate
    ? format(
        parseISO(birthdate),
        i18n.language === "fr" ? "do MMMM yyyy" : "MMMM d, yyyy",
        { locale: i18n.language === "fr" ? frCA : enCA },
      )
    : "";

  const mappedSourceProviderName =
    verificationProvider && isSourceProvider(verificationProvider)
      ? t(SOURCE_PROVIDER_NAME_KEYS[verificationProvider], { ns: "idv" })
      : undefined;
  const sourceOfInformation =
    mappedSourceProviderName ||
    sourceDisplay?.documents?.[0]?.display_name?.[i18n.language as "en" | "fr"];
  const verificationTime = claims?.verification?.time;
  const verifiedDate = verificationTime
    ? new Intl.DateTimeFormat(i18n.language, {
        year: "numeric",
        month: "long",
        day: "numeric",
      }).format(new Date(verificationTime))
    : undefined;

  const startIdentityVerificationFlow = path(
    PAGES.idvStartIdentityProofingPage,
    {
      language: language,
      journeyType: IDV_JOURNEY_TYPE.UPDATE,
    },
  );

  if (!idvFeatureEnabled) {
    return null;
  }

  const DateOfBirthSection = dateOfBirth ? (
    <GcdsContainer>
      <GcdsHeading tag="h3" marginTop="0" marginBottom="0">
        {t("ProvenInformationCard.dateOfBirth")}
      </GcdsHeading>
      <GcdsText marginTop="200" marginBottom="0">
        {formatFrenchOrdinalDate(dateOfBirth, i18n.language)}
      </GcdsText>
    </GcdsContainer>
  ) : null;

  const SourceOfInformationSection =
    sourceOfInformation || verifiedDate ? (
      <GcdsContainer>
        {sourceOfInformation && (
          <>
            <GcdsHeading tag="h3" marginTop="0" marginBottom="0">
              {t("ProvenInformationCard.sourceOfInformation")}
            </GcdsHeading>
            <GcdsText marginTop="200">{sourceOfInformation}</GcdsText>
          </>
        )}
        {verifiedDate && (
          <VerifiedBadge
            text={
              <>
                {t("ProfileHome.verifiedOn")}{" "}
                {formatFrenchOrdinalDate(verifiedDate, i18n.language)}
              </>
            }
          />
        )}
      </GcdsContainer>
    ) : null;

  const sections = [
    <GcdsContainer key="name">
      <GcdsHeading tag="h3" marginTop="300" marginBottom="0">
        {t("ProvenInformationCard.name")}
      </GcdsHeading>
      <GcdsText marginTop="200" marginBottom="0">
        {name}
      </GcdsText>
    </GcdsContainer>,
    DateOfBirthSection,
    SourceOfInformationSection,
    <GcdsContainer key="update">
      <GcdsText>{t("ProvenInformationCard.updateInfo")}</GcdsText>
      <GcdsText>
        <GcdsLink href={startIdentityVerificationFlow}>
          {t("ProvenInformationCard.updateButton")}
        </GcdsLink>
      </GcdsText>
    </GcdsContainer>,
  ];

  return (
    <GcdsContainer className="sectionCard">
      <GcdsGrid columns="1" gap="300">
        {sections.map((section, index) => (
          <Fragment key={index}>
            {index > 0 && (
              <GcdsContainer className="separator" style={{ margin: "0" }} />
            )}
            {section}
          </Fragment>
        ))}
      </GcdsGrid>
    </GcdsContainer>
  );
}
