/*
 * Re-export wrapper for gradual migration to unified component
 * @deprecated Use InPersonVerificationProviderPage with provider="canada_post" instead
 */
import InPersonVerificationProviderPage from "../shared/InPersonVerificationProviderPage";

export default function SelectIdPage() {
  return <InPersonVerificationProviderPage provider="canada_post" />;
}
