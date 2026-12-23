# In-person Identity Verification Code Generation Flow

This document describes the end-to-end sequence for generating an in-person verification code across:

- the selfservice webapp frontend (manage app)
- the selfservice backend
- idv-data-store

It covers the Service Canada Centre in-person path, which makes these calls:

- frontend -> `POST /v1/identity-verification/in-person` (selfservice backend)
- backend -> `POST /v1/identity-verifications/in-person` (idv-data-store)

For how the backend talks to idv-data-store in general (token exchange, scopes, error mapping), see [IDV Data Store Integration Layer](idv_data_store_integration_layer.md).

## Sequence Diagram

```mermaid
sequenceDiagram
  autonumber

  actor User
  participant FE as Frontend (InPersonVerificationProviderDetailsPage)
  participant BE as Selfservice Backend
  participant IV as IBM Verify
  participant IDS as idv-data-store API
  participant REDIS as IDS Redis (rate limits)
  participant DB as IDS DB
  participant NOTIFY as GC Notify

  User->>FE: Submit valid Service Canada Centre ID details form
  FE->>BE: POST /v1/identity-verification/in-person<br/>session cookie + X-CSRF-Token

  BE->>BE: CSRFMiddleware: compare X-CSRF-Token with session token
  alt CSRF token missing or invalid
    BE-->>FE: 403 CSRF token missing or invalid
  end

  Note over BE,IV: get_users_current_session()
  BE->>IV: POST /oauth2/introspect (user access token, if any)
  IV-->>BE: active: true / false

  alt Session missing or token inactive
    BE-->>FE: 401 authentication failure
    FE->>FE: handleApiError() redirects to login
  end

  Note over BE,IV: require_idv_feature_access
  BE->>IV: GET /v2.0/Me (user access token)
  IV-->>BE: Profile incl. groups

  alt Not in IDV feature-flag group
    BE-->>FE: 403 Forbidden
  else Session valid and feature enabled
    BE->>IV: POST /oauth2/token (RFC 8693 token exchange)<br/>subject_token=user_access_token<br/>scope=idv:auth:verified-claims
    IV-->>BE: exchanged delegated access_token
    BE->>IDS: POST /v1/identity-verifications/in-person<br/>Authorization: Bearer exchanged_token<br/>Idempotency-Key: uuid<br/>{verification_provider, applicant}

    IDS->>IDS: validate Bearer + require_scope(idv:auth:verified-claims)<br/>resolve user_id from token claims

    alt Bearer missing/invalid or scope missing
      IDS-->>BE: 401 or 403
      BE-->>FE: error response
    else Bearer accepted
      opt Rate limiting enabled
        IDS->>REDIS: enforce IP rate limit
      end
      IDS->>IV: GET userinfo (exchanged token) -> resolve recipient email
      alt Userinfo lookup fails
        IDS-->>BE: 502
        BE-->>FE: 502
      else No email address in userinfo
        IDS-->>BE: 401
        BE-->>FE: 401 (frontend redirects to sign-in)
      end
      opt Rate limiting enabled
        IDS->>REDIS: enforce per-user cooldown and daily limit
      end

      alt Rate limit exceeded
        IDS-->>BE: 429
        BE-->>FE: 429
      else Allowed
        IDS->>DB: revoke codes and cancel any open cases for the user
        IDS->>DB: create pending in-person case<br/>store hashed verification code<br/>enqueue email in outbox
        IDS->>NOTIFY: send verification code email (outbox)
        alt GC Notify failure
          NOTIFY-->>IDS: error/timeout
          IDS->>IDS: mark outbox message failed (request still succeeds)
        else Email accepted
          NOTIFY-->>IDS: accepted
        end
        IDS-->>BE: 201 {case_id, status, verification_code_display, expires_at}
        BE-->>FE: 201 ResponseModel {verification_code, case_id, status, verification_expires_at}
        FE->>FE: navigate to /in-person/service-canada-centre/idv-code
        FE->>User: Show printable code and expiry details
      end
    end
  end
```

## Notes

- idv-data-store in-person endpoints accept only delegated Bearer tokens. The backend exchanges the user token first and sends only the exchanged token to idv-data-store as `Authorization: Bearer ...`.
- Creating an in-person case uses `IDV_DATA_STORE_IDENTITY_VERIFICATION_SCOPES` (default `idv:auth:verified-claims`). The last-email-sent and resend-email calls use `IDV_DATA_STORE_IN_PERSON_VERIFICATION_SCOPES` (default `idv:in-person-verification:send`).
- Creating a new case cancels any open case for the user and revokes its verification code.
- The applicant details entered on the ID details page are sent to idv-data-store as `applicant`. The recipient email for the code is not taken from the form. idv-data-store derives it from the delegated token through IBM Verify userinfo.
- If GC Notify fails while a case is being created, the request still returns `201` and the user sees the code, but no email arrives. idv-data-store does not retry it automatically, so the user has to use **Resend**.
- **Resend** on the in-person pending page (`InPersonProofingInProgress`) does **not** create a new case. It calls `POST /v1/identity-verification/in-person/resend-email`, which the backend forwards to idv-data-store `POST /v1/in-person-verification/resend-email` to resend the existing active code.
  - Resend goes through the same cooldown, daily and IP throttles as the first send, so it can return `429`. It returns `410` if there is no active code.
  - The pending page shows the same generic resend error for any failure. A `401` also redirects to sign-in.
- **Last-email-sent:** the pending page reads the last send time through `GET /v1/identity-verification/in-person/last-email-sent`, which the backend forwards to idv-data-store `POST /v1/in-person-verification/last-email-sent`.
- The steps inside idv-data-store (rate limits, outbox, GC Notify) summarize the `canadalogin-idv-data-store` repository at the time of writing. For exact limits and behaviour, see that repository.

## Related Files

Selfservice webapp:

- Frontend API client: `frontend/src/features/IDV/api/inPersonIdentityVerificationApi.ts`
- Frontend ID details page: `frontend/src/features/IDV/InPerson/shared/InPersonVerificationProviderDetailsPage.tsx`
- Frontend pending page (resend): `frontend/src/features/IDV/InPerson/shared/InPersonProofingInProgress.tsx`
- Backend route: `backend/app/identity_verification/v1_router.py`
- Backend feature-flag dependency: `backend/app/identity_verification/dependencies.py`
- Backend in-person service: `backend/app/identity_verification/services/in_person_identity_verification.py`
- Backend base data store service: `backend/app/identity_verification/services/base_idv_data_store_service.py`
- Backend token exchange: `backend/app/identity_verification/services/token_exchange.py`

idv-data-store (`cds-snc/canadalogin-idv-data-store`):

- Create case route: `app/identity_verifications/router.py`
- Create case service: `app/identity_verifications/services/create.py`
- Email delivery context and rate limits: `app/in_person_verification/services/send_in_person_verification_code.py`
- Last-email-sent and resend routes: `app/in_person_verification/router.py`
- Auth dependency: `app/security/auth.py`
