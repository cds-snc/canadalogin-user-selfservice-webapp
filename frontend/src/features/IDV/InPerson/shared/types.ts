import type { CSSProperties } from "react";
import type { IdentityDocument } from "../../api/identityDocumentsApi";
import type { ApprovedDocumentValue } from "../../data/approvedDocuments";
import type {
  CanadaPostIdDetailsErrorCodes,
  CanadaPostIdDetailsFormData,
} from "../canada-post/validation/CanadaPostIdDetails.validation";

/**
 * Props for the unified verification provider details page
 */
export interface InPersonVerificationProviderDetailsPageProps {
  provider: "canada_post" | "service_canada";
}

/**
 * State passed through navigation to the details page
 */
export type InPersonVerificationProviderIdDetailsLocationState = {
  document?: IdentityDocument;
  idType?: ApprovedDocumentValue;
  formData?: CanadaPostIdDetailsFormData;
  proofOfAddressAcknowledged?: boolean;
  proofOfAddress?: string;
};

/**
 * Style objects for form field spacing
 */
export const FORM_FIELD_STYLES = {
  addressFieldSpacing: {
    "--gcds-input-margin": "0 0 2.5rem",
    "--gcds-select-margin": "0 0 2.5rem",
  } as CSSProperties,
  dateInputNoTrailingSpace: {
    "--gcds-input-margin": "0",
    "--gcds-select-margin": "0",
  } as CSSProperties,
};

/**
 * Mapping of document keys to ID type values
 */
export const ID_TYPE_BY_DOCUMENT: Record<string, string> = {
  DRIVERS_LICENCE: "driverLicence",
  PASSPORT: "passport",
  PROVINCIAL_PHOTO_ID: "photoIDServiceCard",
  PROVINCIAL_HEALTH_CARD: "photoIDHealthCard",
  PERMANENT_RESIDENT_CARD: "canadianPRCard",
  INDIAN_STATUS_CARD: "indianStatus",
  COMBO_CARD: "COMBO_CARD",
};

/**
 * HTML element IDs for form fields
 */
export const FIELD_IDS: Record<keyof CanadaPostIdDetailsErrorCodes, string> = {
  idExpiryDate: "id-expiry-date-input",
  documentOptionId: "select-document-option",
  province: "select-province",
  firstName: "first-name-input",
  lastName: "last-name-input",
  dateOfBirth: "date-of-birth-input",
  address: "address-input",
  cityTown: "city-town-input",
  postalCode: "postal-code-input",
};

/**
 * Constants for form handling
 */
export const FORM_CONSTANTS = {
  ERROR_SUMMARY_ID: "in-person-verification-provider-id-details-error-summary",
  CANADA_COUNTRY_CODE: "CA",
};
