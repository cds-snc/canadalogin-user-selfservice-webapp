const SOURCE_PROVIDER_NAME_KEYS = {
  bluink: "SourceProviderNames.bluink",
  canada_post: "SourceProviderNames.canadaPost",
  service_canada: "SourceProviderNames.serviceCanada",
  provincial_verification: "SourceProviderNames.provincialVerification",
} as const;

type SourceProvider = keyof typeof SOURCE_PROVIDER_NAME_KEYS;

function isSourceProvider(provider: string): provider is SourceProvider {
  return Object.prototype.hasOwnProperty.call(
    SOURCE_PROVIDER_NAME_KEYS,
    provider,
  );
}

export function getSourceProviderNameKey(provider: string | null | undefined) {
  return provider && isSourceProvider(provider)
    ? SOURCE_PROVIDER_NAME_KEYS[provider]
    : undefined;
}
