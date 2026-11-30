export type ApprovedDocumentValue =
  | "driverLicence"
  | "photoIDHealthCard"
  | "photoIDServiceCard"
  | "passport"
  | "canadianPRCard"
  | "indianStatus"
  | "COMBO_CARD"
  | "noIds";

export const APPROVED_DOCUMENT_VALUES: ApprovedDocumentValue[] = [
  "driverLicence",
  "photoIDHealthCard",
  "photoIDServiceCard",
  "passport",
  "canadianPRCard",
  "indianStatus",
  "noIds",
];

const APPROVED_DOCUMENT_VALUE_SET = new Set<string>(APPROVED_DOCUMENT_VALUES);

export const getApprovedDocumentDisplayName = (
  value: string | undefined,
  translate: (key: string) => string,
): string | undefined => {
  const documentValue = value?.trim();
  if (!documentValue) {
    return undefined;
  }

  return APPROVED_DOCUMENT_VALUE_SET.has(documentValue)
    ? translate(`ApprovedDocuments.${documentValue}`)
    : documentValue;
};

export const APPROVED_DOCUMENT_VALUES_WITHOUT_NO_IDS: ApprovedDocumentValue[] =
  APPROVED_DOCUMENT_VALUES.filter((doc) => doc !== "noIds");
