# IDV Data Store Integration Layer

This document describes the integration layer for all communication from the selfservice backend to idv-data-store.

Related documentation:

- [In-person identity verification flow](idv_in_person_verification_flow.md)
- [Bruno collection for manually testing the token exchange](../../bruno/idv-data-store/README.md)

## Overview

The browser never calls idv-data-store directly. The selfservice backend acts on behalf of the signed-in user:

1. The browser calls a selfservice backend route under `/v1/identity-verification/...` with its session cookie. For state-changing methods (such as `POST`), `CSRFMiddleware` also requires a valid `X-CSRF-Token` header.
2. `get_users_current_session` loads the user's IBM Verify access token from the Redis-backed server session and introspects it with IBM Verify. If the token is missing or inactive, the request fails with `401` (an inactive token also clears the session).
3. The router-level dependency `require_idv_feature_access` fetches the user's IBM Verify profile and returns `403` unless the user is in the `IDV_FEATURE_FLAG_GROUP_ID` group.
4. The backend exchanges the user's access token with IBM Verify for a narrowly scoped, delegated access token (RFC 8693 Token Exchange), using the dedicated STS client.
5. The backend calls idv-data-store with only the exchanged token, sent as `Authorization: Bearer ...`.
6. idv-data-store introspects the exchanged token with IBM Verify. It checks that the token is active, that the issuer is the configured IBM Verify tenant, and that the client is a trusted client (the STS client or idv-data-store's own client). It also checks that the token has the scope the endpoint requires.

The user's original access token is never sent to idv-data-store. The STS client secret and all tokens remain server-side.

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant FE as Frontend (manage app)
  participant BE as Selfservice Backend
  participant REDIS as Session store (Redis)
  participant IV as IBM Verify
  participant IDS as idv-data-store

  User->>FE: Start an IDV action
  FE->>BE: GET/POST /v1/identity-verification/...<br/>session cookie (+ X-CSRF-Token on POST)
  BE->>REDIS: Load session by session cookie
  REDIS-->>BE: Session (user access token, CSRF token)

  opt State-changing request (POST)
    BE->>BE: CSRFMiddleware: compare X-CSRF-Token with session token
    alt CSRF check fails
      BE-->>FE: 403 CSRF token missing or invalid
    end
  end

  Note over BE,IV: get_users_current_session()
  alt No user access token in session
    BE-->>FE: 401 (frontend redirects to sign-in)
  else Token present
    BE->>IV: POST /oauth2/introspect<br/>token=user access token<br/>(authenticated with backend API client)
    IV-->>BE: active: true / false
    alt Token inactive
      BE->>REDIS: Clear session
      BE-->>FE: 401 (frontend redirects to sign-in)
    end
  end

  Note over BE,IV: require_idv_feature_access
  BE->>IV: GET /v2.0/Me<br/>Authorization: Bearer user access token
  IV-->>BE: Profile incl. groups
  alt User not in IDV_FEATURE_FLAG_GROUP_ID
    BE-->>FE: 403 IDV feature access is not enabled
  end

  Note over BE,IV: BaseIdvDataStoreService._request() - once per idv-data-store call
  BE->>IV: POST /oauth2/token (RFC 8693)<br/>grant_type=token-exchange<br/>client_id/secret=IDV_DATA_STORE_STS_CLIENT_*<br/>subject_token=user access token<br/>scope=operation scope
  alt Exchange fails or no access_token
    IV-->>BE: Error (e.g. 400 invalid scope, 401)
    BE-->>FE: Mapped error (see Error Handling)
  else Exchange succeeds
    IV-->>BE: Delegated access_token
    BE->>IDS: GET/POST /v1/...<br/>Authorization: Bearer delegated token<br/>(+ Idempotency-Key on create operations)
    IDS->>IV: POST introspect delegated token
    IV-->>IDS: active, iss, client_id, scope, sub
    alt Inactive, untrusted issuer, or untrusted client
      IDS-->>BE: 401
      BE-->>FE: 401 (frontend redirects to sign-in)
    else Required scope missing
      IDS-->>BE: 403
      BE-->>FE: 403
    else Token accepted
      IDS->>IDS: Resolve user from token claims and run operation
      IDS-->>BE: 2xx response or business error (400/404/409/429)
      BE-->>FE: ResponseModel or mapped error
    end
  end
```

Notes on the diagram:

- FastAPI caches `get_users_current_session` within a request, so the route and `require_idv_feature_access` share one introspection call.
- The backend authenticates its own introspection call with a client-credentials token. That token is cached for the backend's IBM Verify API client and is separate from the STS client.
- Each idv-data-store operation may make further calls of its own. For example, the in-person create operation calls IBM Verify userinfo with the delegated token to find the recipient email (see [In-person identity verification flow](idv_in_person_verification_flow.md)).

## Current Module Structure

All idv-data-store integration code lives under `backend/app/identity_verification/`:

```
identity_verification/
  __init__.py
  dependencies.py                       # require_idv_feature_access (IDV feature-flag gate)
  schemas.py                            # Pydantic request/response models
  v1_router.py                          # FastAPI routes (/v1/identity-verification)
  services/
    token_exchange.py                   # RFC 8693 token exchange against IBM Verify
    base_idv_data_store_service.py      # Shared HTTP transport base class
    in_person_identity_verification.py  # InPersonIdentityVerificationClient
    online_identity_verification.py     # OnlineIdentityVerificationClient
    identity_verification_claims.py     # IdentityVerificationClaimsClient
    identity_documents.py               # IdentityDocumentsClient
    redirect_target_url.py              # Redis-backed RP target URL storage
```

`redirect_target_url.py` is **not** part of the idv-data-store integration. It stores the post-IDV redirect URL in the Redis session.

## Access Control

Every route in `v1_router.py` depends on `require_idv_feature_access` (`dependencies.py`). It:

1. Resolves the user's access token through `get_users_current_session`. A missing or inactive token raises `OAuthError`.
2. Fetches the user's IBM Verify profile.
3. Returns `403 Forbidden` unless `IDV_FEATURE_FLAG_GROUP_ID` is set and the user is a member of that group.

## Route Map

All browser routes are under `/v1/identity-verification` and are defined in `v1_router.py`.

| Browser route                                      | Calls                                                               |
| -------------------------------------------------- | ------------------------------------------------------------------- |
| `POST /in-person`                                  | `InPersonIdentityVerificationClient.send_code`                      |
| `GET /in-person/last-email-sent`                   | `InPersonIdentityVerificationClient.get_last_email_sent`            |
| `POST /in-person/resend-email`                     | `InPersonIdentityVerificationClient.resend_email`                   |
| `POST /online`                                     | `OnlineIdentityVerificationClient.create_case`                      |
| `GET /claims`                                      | `IdentityVerificationClaimsClient.get_verified_claims`              |
| `GET /identity-documents`                          | `IdentityDocumentsClient.list_documents`                            |
| `GET /identity-documents/proof-of-residence`       | `IdentityDocumentsClient.list_proof_of_residence`                   |
| `GET /target-url`, `POST /target-url`              | Redis session only                                                  |
| `GET /online`, `GET /online/mock-success-response` | Legacy, not idv-data-store (removal tracked in [#2745][issue-2745]) |

[issue-2745]: https://github.com/cds-snc/canadalogin-user-selfservice-webapp/issues/2745

## Current Classes

### `BaseIdvDataStoreService` (`services/base_idv_data_store_service.py`)

Shared base class for all idv-data-store operations. It provides:

- `_get(endpoint, *, scope, context, include_idempotency_key)` / `_post(endpoint, *, scope, context, payload, include_idempotency_key)`
- `_request(...)`: exchanges the user token through `exchange_token_for_idv_data_store`, builds the headers (`Authorization`, `Accept`, and an optional `Idempotency-Key`), then dispatches the request. Transport errors are passed to `RequestErrorHandler`.
- `_dispatch_request(...)`: uses the shared `AsyncClient` (`request.app.state.request_client`). For loopback URLs where TLS verification is disabled, it uses a short-lived client with `verify=False` instead. Unverified TLS is limited to loopback URLs and is enabled by default only for `ENVIRONMENT=local`. To test other environment behaviour against a self-signed loopback service, set `IDV_DATA_STORE_ALLOW_INSECURE_LOOPBACK_TLS=true` in a local debug profile. Remote hosts always use certificate verification.

Every outbound call performs a fresh token exchange. Tokens are not cached or reused across operations.

When `include_idempotency_key=True`, a new random UUID is generated for each outbound request. It does **not** remove duplicates when the user retries the action, because a retry produces a new key. At the time of writing, idv-data-store requires the `Idempotency-Key` header on case-creation endpoints but does not yet persist or enforce it.

### `InPersonIdentityVerificationClient(BaseIdvDataStoreService)` (`services/in_person_identity_verification.py`)

| Method                  | idv-data-store endpoint                           | Scope config key                               | Idempotency key | Returns         |
| ----------------------- | ------------------------------------------------- | ---------------------------------------------- | --------------- | --------------- |
| `send_code(payload)`    | `POST /v1/identity-verifications/in-person`       | `IDV_DATA_STORE_IDENTITY_VERIFICATION_SCOPES`  | Yes             | `ResponseModel` |
| `get_last_email_sent()` | `POST /v1/in-person-verification/last-email-sent` | `IDV_DATA_STORE_IN_PERSON_VERIFICATION_SCOPES` | No              | `ResponseModel` |
| `resend_email()`        | `POST /v1/in-person-verification/resend-email`    | `IDV_DATA_STORE_IN_PERSON_VERIFICATION_SCOPES` | No              | `ResponseModel` |

`send_code` defaults `verification_provider` to `"service_canada"` and `applicant` to `{}` if they are not provided. If idv-data-store returns a body that is already in `ResponseModel` shape (contains both `success` and `message`), the body is returned unchanged. Otherwise, the response is mapped to:

```python
{
    "verification_code": body.get("verification_code_display"),
    "case_id": body.get("case_id"),
    "status": body.get("status"),
    "verification_expires_at": body.get("expires_at"),
}
```

`resend_email` reuses the user's active verification code and does not create a new case or require applicant data. It returns the send timestamp and whether the email was sent.

The router calls the module-level functions `create_in_person_identity_verification_case`, `get_last_email_sent`, and `resend_in_person_verification_email`. Each one creates the client and delegates to it:

```python
settings = get_configuration()
operation = InPersonIdentityVerificationClient(
    global_http_client,
    user_access_token,
    settings=settings,
)
return await operation.send_code(payload)
```

### `OnlineIdentityVerificationClient(BaseIdvDataStoreService)` (`services/online_identity_verification.py`)

| Method                     | idv-data-store endpoint                                    | Scope config key                            | Idempotency key | Returns                              |
| -------------------------- | ---------------------------------------------------------- | ------------------------------------------- | --------------- | ------------------------------------ |
| `create_case(payload)`     | `POST /v1/identity-verifications/online`                   | `IDV_DATA_STORE_ONLINE_VERIFICATION_SCOPES` | Yes             | `CreateIdentityVerificationResponse` |
| `reissue_session(case_id)` | `POST /v1/identity-verifications/{case_id}/online-session` | `IDV_DATA_STORE_ONLINE_VERIFICATION_SCOPES` | Yes             | `ReissueOnlineSessionResponse`       |

Both methods resolve relative `online_verification_url` values against `IDV_DATA_STORE_BASE_URL` before returning.

`create_case` also has a fallback that calls `reissue_session` if it receives `409` with `detail.error == "open_case_exists"`. idv-data-store does not currently return that response, because creating a case cancels the user's open cases. No browser route calls `reissue_session` directly.

Unlike the in-person client, the online client returns typed domain objects, and the router wraps them in `ResponseModel`.

### `IdentityVerificationClaimsClient(BaseIdvDataStoreService)` (`services/identity_verification_claims.py`)

| Method                  | idv-data-store endpoint                         | Scope config key                              | Returns                    |
| ----------------------- | ----------------------------------------------- | --------------------------------------------- | -------------------------- |
| `get_verified_claims()` | `GET /v1/users/me/identity-verification/claims` | `IDV_DATA_STORE_IDENTITY_VERIFICATION_SCOPES` | `dict` (raw response JSON) |

The module-level function `get_verified_claims` is exposed to the frontend as `GET /v1/identity-verification/claims`.

### `IdentityDocumentsClient(BaseIdvDataStoreService)` (`services/identity_documents.py`)

| Method                      | idv-data-store endpoint                         | Scope config key                           | Returns                                                            |
| --------------------------- | ----------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------ |
| `list_documents(types)`     | `GET /v1/identity-documents`                    | `IDV_DATA_STORE_IDENTITY_DOCUMENTS_SCOPES` | `ResponseModel` (`data` is a list of `IdentityDocument`)           |
| `list_proof_of_residence()` | `GET /v1/identity-documents/proof-of-residence` | `IDV_DATA_STORE_IDENTITY_DOCUMENTS_SCOPES` | `ResponseModel` (`data` is a list of `ProofOfResidenceCredential`) |

- `list_documents` is exposed to the frontend as `GET /v1/identity-verification/identity-documents`. The optional `types` filter is forwarded as repeated query parameters (`?types=PASSPORT&types=DRIVERS_LICENCE`).
- `list_proof_of_residence` is exposed to the frontend as `GET /v1/identity-verification/identity-documents/proof-of-residence`.

idv-data-store owns both catalogs. The selfservice backend validates the responses against its schemas but does not keep its own copy of the document lists.

### `token_exchange.py`

`exchange_token_for_idv_data_store(http_client, user_access_token, scope)` performs an RFC 8693 OAuth 2.0 Token Exchange against IBM Verify and returns the delegated access token.

- **Endpoint:** `POST {IBM_VERIFY_TENANT_URL}/oauth2/token` (`Configuration.token_api_endpoint`)
- **Content type:** `application/x-www-form-urlencoded`
- **Form parameters:**

  | Parameter              | Value                                                      |
  | ---------------------- | ---------------------------------------------------------- |
  | `grant_type`           | `urn:ietf:params:oauth:grant-type:token-exchange`          |
  | `client_id`            | `IDV_DATA_STORE_STS_CLIENT_ID`                             |
  | `client_secret`        | `IDV_DATA_STORE_STS_CLIENT_SECRET`                         |
  | `subject_token`        | The user's IBM Verify access token from the server session |
  | `subject_token_type`   | `urn:ietf:params:oauth:token-type:access_token`            |
  | `requested_token_type` | `urn:ietf:params:oauth:token-type:access_token`            |
  | `scope`                | The operation's configured scope string                    |

- If the exchange request fails, or the response has no `access_token`, the error goes through `RequestErrorHandler` and no idv-data-store call is made (see [Error Handling](#error-handling)).
- Neither the subject token nor the exchanged token is logged.

Only `BaseIdvDataStoreService._request` calls this function. Feature modules must not call it directly.

## Error Handling

`RequestErrorHandler` (`backend/app/utils/request_error_handler.py`) handles token-exchange failures and idv-data-store error responses:

| Upstream result                                                              | Status      | `message` in the response body                 |
| ---------------------------------------------------------------------------- | ----------- | ---------------------------------------------- |
| `400`, `404`, `429`                                                          | Same status | The upstream `messageId`, or a generic message |
| `401`                                                                        | `401`       | `"Authentication failed. Please try again."`   |
| Any other HTTP error status                                                  | Same status | `"<context> failed"`                           |
| Timeout                                                                      | `504`       | `"<context> timed out"`                        |
| Other network/transport error                                                | `502`       | `"<context> failed"`                           |
| Schema mismatch: identity documents, proof of residence                      | `422`       | `"Validation Error"`                           |
| Schema mismatch: online create and reissue, in-person last-email-sent/resend | `422`       | `"The provided data is not valid."`            |
| Any other exception (includes an exchange response with no `access_token`)   | `500`       | `"Unexpected <context> error"`                 |

The browser receives errors in this shape. There is no `detail` field:

```json
{
  "correlation_id": "<uuid>",
  "success": false,
  "message": "<value from the table>"
}
```

- Only a **top-level** upstream `messageId` is read. A body shaped `{"detail": {...}}`, which is how idv-data-store returns errors, gets the generic message.
- Upstream `Retry-After` headers are not forwarded on `429`.
- A `401` raises `OAuthError`, and the user signs in again.
- The second schema mismatch row is not caught by `RequestErrorHandler`. It reaches the global `validation_error_handler`, so a `422` on those routes does not necessarily mean the browser sent bad input.

These rules also apply to the token-exchange call to IBM Verify. For example, if IBM Verify rejects the exchange with `400` (such as an invalid or unauthorized scope), the user gets `400`. If it returns `401`, the user is treated as signed out.

The `context` string passed to `_get` / `_post` is used in log messages and error details. Keep it specific to the operation, for example `"idv-data-store verified claims request"`.

## Schemas (`schemas.py`)

| Model                                                                  | Purpose                                                                   |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `CreateInPersonIdentityVerificationRequest`                            | Router body for `POST /in-person`                                         |
| `InPersonApplicantRequest` / `InPersonApplicantAddressRequest`         | Nested applicant fields                                                   |
| `CreateOnlineIdentityVerificationRequest`                              | Router body for `POST /online`                                            |
| `CreateIdentityVerificationResponse`                                   | Typed response from `OnlineIdentityVerificationClient.create_case`        |
| `ReissueOnlineSessionResponse`                                         | Typed response from `OnlineIdentityVerificationClient.reissue_session`    |
| `CaseStatus`                                                           | Enum: `pending`, `in_progress`, `verified`, `failed`, `cancelled`         |
| `StoreTargetUrlRequest`                                                | Router body for `POST /target-url`                                        |
| `IdentityDocument` / `IdentityDocumentOption` / `IdentityDocumentType` | Approved identity documents catalog returned by `IdentityDocumentsClient` |
| `ProofOfResidenceCredential`                                           | Proof-of-residence credentials returned by `IdentityDocumentsClient`      |

## Configuration

Settings are read from the environment or `.env` (`backend/app/config.py`). `IDV_DATA_STORE_*` settings live in `IdvDataStoreConfig`:

| Variable                                     | Default                                           | Purpose                                                                            |
| -------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `IDV_DATA_STORE_BASE_URL`                    | `https://idv.dev.login-connexion.alpha.canada.ca` | Base URL of idv-data-store                                                         |
| `IDV_DATA_STORE_STS_CLIENT_ID`               | Empty                                             | IBM Verify API client used only for the token exchange                             |
| `IDV_DATA_STORE_STS_CLIENT_SECRET`           | Empty                                             | Secret for that client. Never commit it or log it                                  |
| `IDV_DATA_STORE_ALLOW_INSECURE_LOOPBACK_TLS` | `false`                                           | Allows unverified TLS for loopback idv-data-store URLs outside `ENVIRONMENT=local` |
| `IDV_DATA_STORE_*_SCOPES`                    | See [Active scopes](#active-scopes)               | Scopes requested for each operation group                                          |
| `IDV_FEATURE_FLAG_GROUP_ID`                  | Empty                                             | Every IDV route returns `403` without it (see [Access Control](#access-control))   |

> **Local development:** unless you override `IDV_DATA_STORE_BASE_URL`, your local backend calls the **dev** idv-data-store. The base URL and STS client entries are commented out in `backend/.env.example`; uncomment and set them, for example `http://localhost:8100` for the base URL.

`ENVIRONMENT=local` allows unverified loopback TLS regardless of the override. The IBM Verify tenant URL comes from `IBM_VERIFY_TENANT_URL`.

In IBM Verify, the STS client must be allowed to perform token exchange and to issue every scope configured below. Otherwise the exchange fails before idv-data-store is called.

### Active scopes

Scope values are space-separated strings.

| Config key                                     | Default scope                     | Used by                                                                                                     |
| ---------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `IDV_DATA_STORE_IDENTITY_VERIFICATION_SCOPES`  | `idv:auth:verified-claims`        | `InPersonIdentityVerificationClient.send_code`, `IdentityVerificationClaimsClient.get_verified_claims`      |
| `IDV_DATA_STORE_IN_PERSON_VERIFICATION_SCOPES` | `idv:in-person-verification:send` | `InPersonIdentityVerificationClient.get_last_email_sent`, `InPersonIdentityVerificationClient.resend_email` |
| `IDV_DATA_STORE_ONLINE_VERIFICATION_SCOPES`    | `idv:auth:verified-claims`        | `OnlineIdentityVerificationClient.create_case`, `OnlineIdentityVerificationClient.reissue_session`          |
| `IDV_DATA_STORE_IDENTITY_DOCUMENTS_SCOPES`     | `idv:identity-documents:read`     | `IdentityDocumentsClient.list_documents`, `IdentityDocumentsClient.list_proof_of_residence`                 |

### Active endpoints

These are resolved from `Configuration` properties using `IDV_DATA_STORE_BASE_URL`:

| Property                                                      | Path                                                  |
| ------------------------------------------------------------- | ----------------------------------------------------- |
| `idv_data_store_identity_verification_in_person_endpoint`     | `/v1/identity-verifications/in-person`                |
| `idv_data_store_in_person_verification_last_email_endpoint`   | `/v1/in-person-verification/last-email-sent`          |
| `idv_data_store_in_person_verification_resend_email_endpoint` | `/v1/in-person-verification/resend-email`             |
| `idv_data_store_online_verification_endpoint`                 | `/v1/identity-verifications/online`                   |
| `idv_data_store_online_session_endpoint(case_id)`             | `/v1/identity-verifications/{case_id}/online-session` |
| `idv_data_store_verified_claims_endpoint`                     | `/v1/users/me/identity-verification/claims`           |
| `idv_data_store_identity_documents_endpoint`                  | `/v1/identity-documents`                              |
| `idv_data_store_proof_of_residence_endpoint`                  | `/v1/identity-documents/proof-of-residence`           |

## Performance Considerations

Each browser request that reaches idv-data-store results in several upstream calls:

- token introspection (`get_users_current_session`)
- a profile lookup (`require_idv_feature_access`)
- one token exchange per idv-data-store call
- the idv-data-store call itself

## Adding a New idv-data-store Operation

1. Add an endpoint property for the idv-data-store path in `Configuration` (`backend/app/config.py`).
2. Reuse an existing scope setting, or add a new `IDV_DATA_STORE_*_SCOPES` field to `IdvDataStoreConfig`. Make sure the STS client in IBM Verify is allowed to issue the scope. If you add a setting, also add it to `backend/.env.example` and the [Configuration](#configuration) tables.
3. Add a method to an existing client, or create a new subclass of `BaseIdvDataStoreService`. Call `self._get` / `self._post` with the endpoint, scope, a specific `context`, and `include_idempotency_key=True` for operations that create state.
4. Call `response.raise_for_status()` inside `try` and pass failures to `RequestErrorHandler.handle`.
5. Add a module-level function that creates the client, and call it from a route in `v1_router.py`. The router-level `require_idv_feature_access` dependency applies automatically.
6. Add Pydantic schemas to `schemas.py` for typed responses.
7. Add tests under `backend/tests/` that patch `exchange_token_for_idv_data_store` on the base module (see `test_identity_verification_claims.py` for an example).
8. In the frontend, add an API function under `frontend/src/features/IDV/api/`. Use `axios`, which `frontend/src/utils/csrf.ts` configures to send the `X-CSRF-Token` header that `POST` routes require. Pass errors to `handleApiError` so that a `401` redirects to sign-in.
9. Update this document.
