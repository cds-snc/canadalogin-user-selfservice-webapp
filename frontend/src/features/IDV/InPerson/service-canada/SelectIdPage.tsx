/*
 * Re-export wrapper for gradual migration to unified component
 * @deprecated Use InPersonVerificationProviderPage with provider="service_canada" instead
 */
import InPersonVerificationProviderPage from "../shared/InPersonVerificationProviderPage";

export const SERVICE_CANADA_CENTRE_DOCUMENTS: {
  idType:
    | "passport"
    | "driverLicence"
    | "photoIDServiceCard"
    | "photoIDHealthCard"
    | "canadianPRCard"
    | "indianStatus"
    | "COMBO_CARD";
  hintKey?: string;
}[] = [
  { idType: "passport" },
  { idType: "driverLicence" },
  { idType: "photoIDServiceCard" },
  {
    idType: "photoIDHealthCard",
    hintKey: "ServiceCanadaCentre.documents.photoIDHealthCard.hint",
  },
  { idType: "canadianPRCard" },
  { idType: "indianStatus" },
  {
    idType: "COMBO_CARD",
    hintKey: "ServiceCanadaCentre.documents.COMBO_CARD.hint",
  },
];

export default function SelectIdPage() {
  return <InPersonVerificationProviderPage provider="service_canada" />;
}
