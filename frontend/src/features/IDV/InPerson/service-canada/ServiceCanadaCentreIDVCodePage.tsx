/*
 * Re-export wrapper for gradual migration to unified component
 * @deprecated Use InPersonVerificationProviderCodePage with provider="service_canada" instead
 */
import InPersonVerificationProviderCodePage from "../shared/InPersonVerificationProviderCodePage";

export default function ServiceCanadaCentreIDVCodePage() {
  return <InPersonVerificationProviderCodePage provider="service_canada" />;
}
