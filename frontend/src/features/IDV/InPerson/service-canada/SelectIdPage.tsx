/*
 * Re-export wrapper for gradual migration to unified component
 * @deprecated Use InPersonVerificationProviderPage with provider="service_canada" instead
 */
import InPersonVerificationProviderPage from "../shared/InPersonVerificationProviderPage";

export default function SelectIdPage() {
  return <InPersonVerificationProviderPage provider="service_canada" />;
}
