import { PAGES } from "../../../../utils/constants";
import { path } from "../../../../utils/routeHelpers";
import type { IdentityDocument } from "../../api/identityDocumentsApi";
import type { ApprovedDocumentValue } from "../../data/approvedDocuments";

export type VerificationProvider = "canada_post" | "service_canada";

export type ProviderConfig = {
  provider: VerificationProvider;
  translationPrefix: string;
  listPage: string;
  detailsPage: string;
  codePage: string;
  proofOfAddressPage?: string;
  hasProofOfAddressFlow: boolean;
  documentKey: string; // "document" for canada_post, "idType" for service_canada
};

export type InPersonVerificationProviderPageState = {
  document?: IdentityDocument;
  idType?: ApprovedDocumentValue;
};

export const getProviderConfig = (
  provider: VerificationProvider,
  language: string,
  journeyType: string,
): ProviderConfig => {
  const baseConfig = {
    canada_post: {
      provider: "canada_post" as const,
      translationPrefix: "VisitCanadaPost",
      listPage: path(PAGES.idvVisitCanadaPostPage, { language, journeyType }),
      detailsPage: path(PAGES.idvCanadaPostIdDetailsPage, {
        language,
        journeyType,
      }),
      codePage: path(PAGES.idvProofingBarcodeCanadaPostPage, {
        language,
        journeyType,
      }),
      proofOfAddressPage: path(PAGES.idvCanadaPostProofOfAddressPage, {
        language,
        journeyType,
      }),
      hasProofOfAddressFlow: true,
      documentKey: "document",
    },
    service_canada: {
      provider: "service_canada" as const,
      translationPrefix: "ServiceCanadaCentre",
      listPage: path(PAGES.idvServiceCanadaCentrePage, {
        language,
        journeyType,
      }),
      detailsPage: path(PAGES.idvServiceCanadaCentreIdDetailsPage, {
        language,
        journeyType,
      }),
      codePage: path(PAGES.idvServiceCanadaCentreCodePage, {
        language,
        journeyType,
      }),
      hasProofOfAddressFlow: false,
      documentKey: "idType",
    },
  };

  return baseConfig[provider];
};

export const useProviderConfig = (
  provider: VerificationProvider,
  language: string,
  journeyType: string,
): ProviderConfig => {
  return getProviderConfig(provider, language, journeyType);
};
