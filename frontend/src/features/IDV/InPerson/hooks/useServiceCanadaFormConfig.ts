import type { ApprovedDocumentValue } from "../../data/approvedDocuments";

/**
 * Determines if the selected ID type requires proof of address
 * Some ID types require an address field to be filled in during verification
 */
export const getIdTypeRequiresProofOfAddress = (
  idType?: ApprovedDocumentValue,
): boolean => {
  if (!idType) {
    return false;
  }

  // ID types that require proof of address documentation
  return (
    idType === "driverLicence" ||
    idType === "photoIDServiceCard" ||
    idType === "COMBO_CARD"
  );
};

/**
 * Custom hook to get Service Canada form configuration based on selected ID type
 */
export const useServiceCanadaFormConfig = (idType?: ApprovedDocumentValue) => {
  const showAddressFields = getIdTypeRequiresProofOfAddress(idType);

  return {
    showAddressFields,
  };
};
