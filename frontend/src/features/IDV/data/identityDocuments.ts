import type {
  IdentityDocument,
  IdentityDocumentOption,
  IdentityDocumentType,
} from "../api/identityDocumentsApi";
import type { ApprovedDocumentValue } from "./approvedDocuments";

export const NO_IDS_VALUE = "noIds";

export type IdDetailsFormVariant = "passport" | "driverLicence" | "default";

type Language = "en" | "fr";

export const getLocalizedName = (
  item: Pick<IdentityDocument | IdentityDocumentOption, "name_en" | "name_fr">,
  language: Language,
): string => (language === "fr" ? item.name_fr : item.name_en);

export const getLocalizedHint = (
  item: Pick<IdentityDocument, "hint_en" | "hint_fr">,
  language: Language,
): string | undefined =>
  (language === "fr" ? item.hint_fr : item.hint_en) || undefined;

// Service Canada identifies documents with its own ids
export const SERVICE_CANADA_ID_TYPES: Record<
  IdentityDocumentType,
  Exclude<ApprovedDocumentValue, "noIds">
> = {
  PASSPORT: "passport",
  DRIVERS_LICENCE: "driverLicence",
  PROVINCIAL_PHOTO_ID: "photoIDServiceCard",
  PROVINCIAL_HEALTH_CARD: "photoIDHealthCard",
  PERMANENT_RESIDENT_CARD: "canadianPRCard",
  INDIAN_STATUS_CARD: "indianStatus",
  COMBO_CARD: "COMBO_CARD",
};

export const getIdDetailsFormVariant = (
  key: IdentityDocumentType,
): IdDetailsFormVariant => {
  if (key === "PASSPORT") {
    return "passport";
  }

  if (key === "DRIVERS_LICENCE") {
    return "driverLicence";
  }

  return "default";
};

export const getIdDetailsHeadingKey = (key: IdentityDocumentType): string => {
  const headingKeyMap: Record<IdentityDocumentType, string> = {
    PASSPORT: "InPersonDetailsConfig.headings.passport",
    DRIVERS_LICENCE: "InPersonDetailsConfig.headings.driverLicence",
    PROVINCIAL_PHOTO_ID: "InPersonDetailsConfig.headings.photoId",
    PROVINCIAL_HEALTH_CARD: "InPersonDetailsConfig.headings.healthCard",
    PERMANENT_RESIDENT_CARD: "InPersonDetailsConfig.headings.permanentResident",
    INDIAN_STATUS_CARD: "InPersonDetailsConfig.headings.indianStatus",
    COMBO_CARD: "InPersonDetailsConfig.headings.comboCard",
  };

  return headingKeyMap[key] || "InPersonDetailsConfig.headings.default";
};

export const isProvinceScopedDocument = (document: IdentityDocument): boolean =>
  document.options.length > 0 &&
  document.options.every((option) => option.option_type === "province");

export const sortOptionsByLabel = (
  options: IdentityDocumentOption[],
  language: Language,
): IdentityDocumentOption[] =>
  [...options].sort((a, b) =>
    getLocalizedName(a, language).localeCompare(
      getLocalizedName(b, language),
      language,
    ),
  );

const SIMPLE_ID_NAMES: Record<string, Record<Language, string>> = {
  PASSPORT: {
    en: "Passport",
    fr: "Passeport",
  },
  DRIVERS_LICENCE: {
    en: "Driver's Licence",
    fr: "Permis de conduire",
  },
  PROVINCIAL_PHOTO_ID: {
    en: "Photo ID or services card",
    fr: "Carte d'identité ou de service avec photo",
  },
  PROVINCIAL_HEALTH_CARD: {
    en: "Health card",
    fr: "Carte de santé",
  },
  PERMANENT_RESIDENT_CARD: {
    en: "Permanent resident card",
    fr: "Carte de résident",
  },
  INDIAN_STATUS_CARD: {
    en: "Secure Certificate of Indian Status",
    fr: "Certificat sécurisé de statut d'Indien",
  },
  COMBO_CARD: {
    en: "Combination driver's licence/health cards",
    fr: "Combinaison permis de conduire/cartes de santé",
  },
};

const APPROVED_DOC_ID_NAMES: Record<string, Record<Language, string>> = {
  passport: SIMPLE_ID_NAMES.PASSPORT,
  driverLicence: SIMPLE_ID_NAMES.DRIVERS_LICENCE,
  photoIDServiceCard: SIMPLE_ID_NAMES.PROVINCIAL_PHOTO_ID,
  photoIDHealthCard: SIMPLE_ID_NAMES.PROVINCIAL_HEALTH_CARD,
  canadianPRCard: SIMPLE_ID_NAMES.PERMANENT_RESIDENT_CARD,
  indianStatus: SIMPLE_ID_NAMES.INDIAN_STATUS_CARD,
  COMBO_CARD: SIMPLE_ID_NAMES.COMBO_CARD,
  noIds: {
    en: "No IDs",
    fr: "Pas de documents",
  },
};

export const getSimpleIdName = (
  key: IdentityDocumentType,
  language: Language,
): string => SIMPLE_ID_NAMES[key]?.[language] || "";

export const getSimpleApprovedDocName = (
  key: ApprovedDocumentValue,
  language: Language,
): string => APPROVED_DOC_ID_NAMES[key]?.[language] || "";
