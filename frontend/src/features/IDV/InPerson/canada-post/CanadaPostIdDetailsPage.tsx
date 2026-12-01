/*
 * Re-export wrapper for gradual migration to unified component
 * @deprecated Use InPersonVerificationProviderDetailsPage with provider="canada_post" instead
 */
import InPersonVerificationProviderDetailsPage, {
  type InPersonVerificationProviderIdDetailsLocationState,
} from "../shared/InPersonVerificationProviderDetailsPage";

// Re-export type for backwards compatibility
export type CanadaPostIdDetailsLocationState =
  InPersonVerificationProviderIdDetailsLocationState;

export default function CanadaPostIdDetailsPage() {
  return <InPersonVerificationProviderDetailsPage provider="canada_post" />;
}
