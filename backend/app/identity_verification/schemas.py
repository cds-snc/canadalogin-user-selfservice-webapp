import re

from pydantic import BaseModel, ConfigDict, field_validator, model_validator
from enum import Enum
from typing import Literal, Optional
from datetime import date, datetime


class InPersonVerificationProvider(str, Enum):
    service_canada = "service_canada"
    canada_post = "canada_post"


class InPersonApplicantAddressRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    street_address: str | None = None
    locality: str | None = None
    region: str | None = None
    postal_code: str | None = None
    country: str | None = None


_PARTIAL_DATE_OF_BIRTH_REGEX = re.compile(r"^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$")


def _validate_partial_date_of_birth(value: str) -> str:
    """Accept a year (YYYY), year and month (YYYY-MM), or full date (YYYY-MM-DD)."""
    match = _PARTIAL_DATE_OF_BIRTH_REGEX.fullmatch(value.strip())
    if not match:
        raise ValueError("date_of_birth must be in YYYY, YYYY-MM or YYYY-MM-DD format")

    year_str, month_str, day_str = match.groups()

    try:
        date(int(year_str), int(month_str or 1), int(day_str or 1))
    except ValueError as exc:
        raise ValueError("date_of_birth must be a valid date") from exc

    return match.group(0)


class InPersonApplicantRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    first_name: str
    last_name: str
    date_of_birth: str
    address: InPersonApplicantAddressRequest | None = None
    id_type: str
    id_expiry_date: date | None = None

    @field_validator("date_of_birth")
    @classmethod
    def validate_date_of_birth(cls, value: str) -> str:
        return _validate_partial_date_of_birth(value)


class CreateInPersonIdentityVerificationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    required_by_rp_client_id: str | None = None
    verification_provider: InPersonVerificationProvider = (
        InPersonVerificationProvider.service_canada
    )
    applicant: InPersonApplicantRequest | None = None

    @model_validator(mode="after")
    def validate_canada_post_address(self):
        if self.verification_provider == InPersonVerificationProvider.canada_post and (
            self.applicant is None or self.applicant.address is None
        ):
            raise ValueError(
                "applicant.address is required when verification_provider is canada_post"
            )
        return self


class StoreTargetUrlRequest(BaseModel):
    target_url: str


class CaseStatus(str, Enum):
    pending = "pending"
    in_progress = "in_progress"
    verified = "verified"
    failed = "failed"
    cancelled = "cancelled"


class CreateOnlineIdentityVerificationRequest(BaseModel):
    required_by_rp_client_id: Optional[str] = None


class CreateIdentityVerificationResponse(BaseModel):
    case_id: str
    status: CaseStatus
    verification_code_display: Optional[str] = None
    online_verification_url: Optional[str] = None
    expires_at: Optional[datetime] = None


class ReissueOnlineSessionResponse(BaseModel):
    case_id: str
    status: CaseStatus
    online_verification_url: str


class IdentityDocumentType(str, Enum):
    DRIVERS_LICENCE = "DRIVERS_LICENCE"
    PASSPORT = "PASSPORT"
    PROVINCIAL_PHOTO_ID = "PROVINCIAL_PHOTO_ID"
    PROVINCIAL_HEALTH_CARD = "PROVINCIAL_HEALTH_CARD"
    PERMANENT_RESIDENT_CARD = "PERMANENT_RESIDENT_CARD"
    INDIAN_STATUS_CARD = "INDIAN_STATUS_CARD"
    COMBO_CARD = "COMBO_CARD"


class IdentityDocumentOption(BaseModel):
    id: int
    name_en: str
    name_fr: str
    option_type: Literal["country", "province", "value"]
    canada_post_id: Optional[str] = None
    country_code: Optional[str] = None
    province_code: Optional[str] = None
    requires_proof: bool


class IdentityDocument(BaseModel):
    key: IdentityDocumentType
    name_en: str
    name_fr: str
    options: list[IdentityDocumentOption]
