import logging
from typing import Optional

from fastapi import APIRouter, Depends, Query, Request, status
from app.auth.services.auth_user_session import get_users_current_session
from app.identity_verification.dependencies import require_idv_feature_access
from app.utils.schemas import ResponseModel
from app.identity_verification.schemas import (
    CreateInPersonIdentityVerificationRequest,
    IdentityDocumentType,
    StoreTargetUrlRequest,
)
from app.identity_verification.services.create_identity_verification import (
    idv_mock_success_response,
    create_identity_verification,
)
from app.identity_verification.services.in_person_identity_verification import (
    create_in_person_identity_verification_case,
    get_last_email_sent,
    resend_in_person_verification_email,
)
from app.identity_verification.services.identity_documents import (
    get_identity_documents,
    get_proof_of_residence_credentials,
)
from app.identity_verification.services.redirect_target_url import (
    get_identity_verification_redirect_url,
    store_identity_verification_target_url,
)
from app.identity_verification.schemas import (
    CreateOnlineIdentityVerificationRequest,
)

from app.identity_verification.services.online_identity_verification import (
    create_online_identity_verification,
)
from app.identity_verification.services.identity_verification_claims import (
    get_verified_claims,
)

logger = logging.getLogger(__name__)
router = APIRouter(dependencies=[Depends(require_idv_feature_access)])


@router.get(
    "/online",
    response_model=ResponseModel,
    status_code=status.HTTP_200_OK,
    tags=["Identity Verification"],
    summary="Starts the online Identity Verification process for a user ",
    description="Registering the user's email with Bluink and returning the Bluink redirect URL.",
)
async def user_identity_verification_registeration(
    request: Request,
    user_access_token: str = Depends(get_users_current_session),
):
    return await create_identity_verification(
        request.app.state.request_client, user_access_token
    )


@router.get(
    "/claims",
    response_model=ResponseModel,
    status_code=status.HTTP_200_OK,
    tags=["Identity Verification"],
    summary="Get the current user's identity verification claims",
    description="Returns the authenticated user's verified identity claims, when available.",
)
async def get_identity_verification_claims(
    request: Request,
    user_access_token: str = Depends(get_users_current_session),
):
    claims = await get_verified_claims(
        request.app.state.request_client,
        user_access_token,
    )
    return ResponseModel(success=True, message="Verified claims retrieved", data=claims)


@router.get(
    "/online/mock-success-response",
    response_model=ResponseModel,
    status_code=status.HTTP_200_OK,
    tags=["Identity Verification"],
    summary="Mock an IDV response for testing purposes",
    description="Generates a mock IDV response for online identity verification.",
)
async def idv_mock_success(
    request: Request,
    user_access_token: str = Depends(get_users_current_session),
):
    return await idv_mock_success_response(
        request.app.state.request_client, user_access_token
    )


@router.post(
    "/in-person",
    response_model=ResponseModel,
    status_code=status.HTTP_201_CREATED,
    tags=["Identity Verification"],
    summary="Create an in-person identity verification case",
    description="Creates an in-person identity verification case in idv-data-store and returns the generated verification code metadata.",
)
async def send_in_person_verification(
    request: Request,
    payload: CreateInPersonIdentityVerificationRequest,
    user_access_token: str = Depends(get_users_current_session),
):
    return await create_in_person_identity_verification_case(
        request.app.state.request_client,
        user_access_token,
        payload.model_dump(mode="json", exclude_none=True),
    )


@router.get(
    "/in-person/last-email-sent",
    response_model=ResponseModel,
    status_code=status.HTTP_200_OK,
    tags=["Identity Verification"],
    summary="Get the last email sent date for in-person verification",
    description="Returns the timestamp of the last in-person verification email sent to the user.",
)
async def get_in_person_last_email_sent(
    request: Request,
    user_access_token: str = Depends(get_users_current_session),
):
    return await get_last_email_sent(
        request.app.state.request_client, user_access_token
    )


@router.post(
    "/in-person/resend-email",
    response_model=ResponseModel,
    status_code=status.HTTP_200_OK,
    tags=["Identity Verification"],
    summary="Re-send the in-person identity verification email",
    description="Re-sends the email using the existing in-person verification code, without creating a new case.",
)
async def resend_in_person_verification(
    request: Request,
    user_access_token: str = Depends(get_users_current_session),
):
    return await resend_in_person_verification_email(
        request.app.state.request_client,
        user_access_token,
    )


@router.get(
    "/identity-documents",
    response_model=ResponseModel,
    status_code=status.HTTP_200_OK,
    tags=["Identity Verification"],
    summary="Get the approved identity documents",
    description=(
        "Returns the approved identity documents and their selection options "
        "from idv-data-store. Omit types to retrieve all document types, or "
        "repeat types to filter (for example ?types=PASSPORT&types=DRIVERS_LICENCE)."
    ),
)
async def list_identity_documents(
    request: Request,
    types: Optional[list[IdentityDocumentType]] = Query(default=None),
    user_access_token: str = Depends(get_users_current_session),
):
    return await get_identity_documents(
        request.app.state.request_client,
        user_access_token,
        types,
    )


@router.get(
    "/identity-documents/proof-of-residence",
    response_model=ResponseModel,
    status_code=status.HTTP_200_OK,
    tags=["Identity Verification"],
    summary="Get the available proof-of-residence credentials",
    description="Returns the proof-of-residence credentials from idv-data-store.",
)
async def list_proof_of_residence_credentials(
    request: Request,
    user_access_token: str = Depends(get_users_current_session),
):
    return await get_proof_of_residence_credentials(
        request.app.state.request_client,
        user_access_token,
    )


@router.post(
    "/target-url",
    response_model=ResponseModel,
    status_code=status.HTTP_200_OK,
    tags=["Identity Verification"],
    summary="Store the relying party target URL for the current IDV session",
    description="Stores the RP target URL in the Redis-backed session so the user can be returned after completing identity verification.",
)
async def store_target_url(
    request: Request,
    payload: StoreTargetUrlRequest,
    user_access_token: str = Depends(get_users_current_session),
):
    return await store_identity_verification_target_url(request, payload.target_url)


@router.get(
    "/target-url",
    response_model=ResponseModel,
    status_code=status.HTTP_200_OK,
    tags=["Identity Verification"],
    summary="Get the post-IDV redirect URL",
    description="Returns the redirect URL the user should be sent to after confirming identity details.",
)
async def get_target_url(
    request: Request,
    user_access_token: str = Depends(get_users_current_session),
):
    return await get_identity_verification_redirect_url(request)


@router.post(
    "/online",
    response_model=ResponseModel,
    status_code=status.HTTP_201_CREATED,
    tags=["Identity Verification"],
    summary="Create Online Identity Verification Case",
    description="Creates an online identity verification case and returns the browser start URL.",
)
async def create_online_identity_verification_case(
    request: Request,
    payload: Optional[CreateOnlineIdentityVerificationRequest] = None,
    user_access_token: str = Depends(get_users_current_session),
):
    create_response = await create_online_identity_verification(
        request.app.state.request_client,
        user_access_token,
        required_by_rp_client_id=(
            payload.required_by_rp_client_id if payload is not None else None
        ),
    )
    return ResponseModel(
        success=True,
        message="Online identity verification case created",
        data=create_response.model_dump(),
    )
