/*
 * Re-export wrapper for gradual migration to unified component
 * @deprecated Use InPersonVerificationProviderCodePage with provider="canada_post" instead
 */
import InPersonVerificationProviderCodePage from "../shared/InPersonVerificationProviderCodePage";

export default function ProofingBarcodeCanadaPostPage() {
  return <InPersonVerificationProviderCodePage provider="canada_post" />;
}
