/*
 * Re-export wrapper for gradual migration to unified component
 * @deprecated Use InPersonVerificationProviderDetailsPage with provider="service_canada" instead
 */
import InPersonVerificationProviderDetailsPage from "../shared/InPersonVerificationProviderDetailsPage";

export default function ServiceCanadaCentreIdDetailsPage() {
  return <InPersonVerificationProviderDetailsPage provider="service_canada" />;
}
