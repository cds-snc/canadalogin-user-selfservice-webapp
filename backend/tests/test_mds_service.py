"""
Tests for the FIDO2 Metadata Service (fido2/mds_service.py)
"""

import dataclasses
import datetime
import enum
import json
from base64 import urlsafe_b64encode
from unittest.mock import AsyncMock, MagicMock, patch
import uuid

import pytest

from app.fido2.services.mds_service import (
    FIDO2MetadataService,
    GLOBALSIGN_ROOT_CERT_URL,
    MDS3_URL,
    REDIS_MDS_TTL,
    _parse_mds3_blob,
    _to_json_safe,
)
from app.config import _BUNDLED_GLOBALSIGN_CERT_PATH
from app.constants.redis_keys import RedisKeys

# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

SAMPLE_AAGUID = "adce0002-35bc-c60a-648b-0b25f1f05503"
SAMPLE_METADATA = {
    "aaguid": SAMPLE_AAGUID,
    "description": "Apple Platform Authenticator",
    "icon": None,
    "authenticator_version": 1,
    "protocol_family": "fido2",
    "attestation_types": ["none"],
    "key_protection": ["hardware", "secure_element"],
    "matcher_protection": ["on_chip"],
    "attachment_hint": ["platform"],
    "status_reports": [{"status": "FIDO_CERTIFIED", "effective_date": "2020-01-01"}],
    "is_known": True,
}


def _make_redis_mock(stored_data: dict | None = None) -> AsyncMock:
    redis = AsyncMock()
    if stored_data is not None:
        redis.get.return_value = json.dumps(stored_data).encode()
    else:
        redis.get.return_value = None
    redis.set.return_value = True
    return redis


def _encode_blob_payload(payload: dict) -> bytes:
    encoded_payload = urlsafe_b64encode(json.dumps(payload).encode()).rstrip(b"=")
    return b"header." + encoded_payload + b".signature"


# ---------------------------------------------------------------------------
# Unit tests: _to_json_safe
# ---------------------------------------------------------------------------


def test_to_json_safe_uuid():
    u = uuid.UUID("adce0002-35bc-c60a-648b-0b25f1f05503")
    assert _to_json_safe(u) == "adce0002-35bc-c60a-648b-0b25f1f05503"


def test_to_json_safe_date():
    d = datetime.date(2020, 1, 1)
    assert _to_json_safe(d) == "2020-01-01"


def test_to_json_safe_datetime():
    dt = datetime.datetime(2020, 6, 15, 12, 0, 0)
    assert _to_json_safe(dt) == "2020-06-15T12:00:00"


def test_to_json_safe_enum():
    class Color(enum.Enum):
        RED = "red"

    assert _to_json_safe(Color.RED) == "red"


def test_to_json_safe_nested_dict():
    u = uuid.UUID("adce0002-35bc-c60a-648b-0b25f1f05503")
    result = _to_json_safe({"id": u, "items": [u]})
    assert result == {
        "id": "adce0002-35bc-c60a-648b-0b25f1f05503",
        "items": ["adce0002-35bc-c60a-648b-0b25f1f05503"],
    }


def test_to_json_safe_bytes():
    import base64

    raw = b"\x00\x01\x02\xff"
    result = _to_json_safe(raw)
    assert isinstance(result, str)
    assert result == base64.b64encode(raw).decode("ascii")


def test_to_json_safe_passthrough():
    assert _to_json_safe(42) == 42
    assert _to_json_safe("hello") == "hello"
    assert _to_json_safe(None) is None
    assert _to_json_safe(3.14) == 3.14


def test_to_json_safe_dataclass_asdict():
    """Verify that _to_json_safe handles output of dataclasses.asdict() correctly."""

    @dataclasses.dataclass
    class Inner:
        uid: uuid.UUID

    @dataclasses.dataclass
    class Outer:
        name: str
        inner: Inner

    raw = dataclasses.asdict(
        Outer(
            name="test",
            inner=Inner(uid=uuid.UUID("adce0002-35bc-c60a-648b-0b25f1f05503")),
        )
    )
    result = _to_json_safe(raw)
    assert result == {
        "name": "test",
        "inner": {"uid": "adce0002-35bc-c60a-648b-0b25f1f05503"},
    }


def test_parse_mds3_blob_defaults_omitted_optional_statement_fields():
    payload = {
        "legalHeader": "test",
        "no": 1,
        "nextUpdate": "2025-01-01",
        "entries": [
            {
                "aaguid": SAMPLE_AAGUID,
                "statusReports": [],
                "timeOfLastStatusChange": "2025-01-01",
                "metadataStatement": {
                    "description": "Test authenticator",
                    "authenticatorVersion": 1,
                    "schema": 3,
                    "upv": [],
                    "attestationTypes": [],
                    "keyProtection": [],
                    "matcherProtection": [],
                    "tcDisplay": [],
                    "attestationRootCertificates": [],
                },
            }
        ],
    }
    blob = _encode_blob_payload(payload)

    with patch(
        "app.fido2.services.mds_service.parse_blob",
        side_effect=TypeError(
            "MetadataStatement.__init__() missing 2 required positional arguments: "
            "'user_verification_details' and 'attachment_hint'"
        ),
    ) as mock_parse_blob:
        metadata = _parse_mds3_blob(blob, b"test-cert")

    mock_parse_blob.assert_called_once_with(blob, b"test-cert")
    statement = metadata[SAMPLE_AAGUID]
    assert statement["user_verification_details"] == []
    assert statement["attachment_hint"] == []
    assert statement["is_known"] is True


def test_parse_mds3_blob_does_not_suppress_signature_errors():
    with patch(
        "app.fido2.services.mds_service.parse_blob",
        side_effect=ValueError("Invalid signature"),
    ):
        with pytest.raises(ValueError, match="Invalid signature"):
            _parse_mds3_blob(b"header.payload.signature", b"test-cert")


# ---------------------------------------------------------------------------
# Unit tests: FIDO2MetadataService.get_metadata
# ---------------------------------------------------------------------------


def test_get_metadata_known_aaguid():
    service = FIDO2MetadataService()
    service._metadata = {SAMPLE_AAGUID: SAMPLE_METADATA}

    result = service.get_metadata(SAMPLE_AAGUID)
    assert result["description"] == "Apple Platform Authenticator"
    assert result["is_known"] is True


def test_get_metadata_normalizes_aaguid():
    service = FIDO2MetadataService()
    service._metadata = {SAMPLE_AAGUID: SAMPLE_METADATA}

    result = service.get_metadata(SAMPLE_AAGUID.upper())
    assert result["is_known"] is True


def test_get_metadata_unknown_aaguid():
    service = FIDO2MetadataService()
    service._metadata = {}

    result = service.get_metadata("00000000-0000-0000-0000-000000000000")
    assert result["is_known"] is False
    assert result["description"] == ""
    assert result["aaguid"] == "00000000-0000-0000-0000-000000000000"


def test_get_all_aaguids():
    service = FIDO2MetadataService()
    service._metadata = {SAMPLE_AAGUID: SAMPLE_METADATA}

    result = service.get_all_aaguids()
    assert result == {SAMPLE_AAGUID: "Apple Platform Authenticator"}


def test_get_stats_initialized():
    service = FIDO2MetadataService()
    service._metadata = {SAMPLE_AAGUID: SAMPLE_METADATA}

    stats = service.get_stats()
    assert stats["total_entries"] == 1
    assert stats["initialized"] is True


def test_get_stats_empty():
    service = FIDO2MetadataService()

    stats = service.get_stats()
    assert stats["total_entries"] == 0
    assert stats["initialized"] is False


# ---------------------------------------------------------------------------
# Async tests: initialize / _load_from_redis
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_initialize_loads_from_redis_cache():
    """If Redis has a valid cache, we should skip the download."""
    service = FIDO2MetadataService()
    redis = _make_redis_mock(stored_data={SAMPLE_AAGUID: SAMPLE_METADATA})

    with patch.object(service, "_refresh") as mock_refresh:
        await service.initialize(redis)
        # Should not download because Redis had data
        mock_refresh.assert_not_called()

    assert service.get_metadata(SAMPLE_AAGUID)["is_known"] is True
    await service.shutdown()


@pytest.mark.asyncio
async def test_initialize_downloads_when_redis_empty():
    """Cold start: Redis has no data, so we should trigger a download."""
    service = FIDO2MetadataService()
    redis = _make_redis_mock(stored_data=None)

    with patch.object(service, "_refresh", new_callable=AsyncMock) as mock_refresh:
        await service.initialize(redis)
        mock_refresh.assert_called_once()

    await service.shutdown()


@pytest.mark.asyncio
async def test_initialize_handles_redis_error_gracefully():
    """If Redis.get raises, we should fall back to downloading."""
    service = FIDO2MetadataService()
    redis = AsyncMock()
    redis.get.side_effect = Exception("Redis connection refused")

    with patch.object(service, "_refresh", new_callable=AsyncMock) as mock_refresh:
        await service.initialize(redis)
        mock_refresh.assert_called_once()

    await service.shutdown()


@pytest.mark.asyncio
async def test_shutdown_cancels_background_task():
    service = FIDO2MetadataService()
    redis = _make_redis_mock(stored_data={SAMPLE_AAGUID: SAMPLE_METADATA})

    await service.initialize(redis)
    assert service._refresh_task is not None
    assert not service._refresh_task.done()

    await service.shutdown()
    assert service._refresh_task.done()


# ---------------------------------------------------------------------------
# Async tests: _refresh
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_refresh_downloads_and_stores_in_redis():
    service = FIDO2MetadataService()
    redis = _make_redis_mock()
    service._redis = redis

    fake_cert = b"fake-cert-bytes"
    fake_blob = b"fake.jwt.blob"
    parsed_data = {SAMPLE_AAGUID: SAMPLE_METADATA}

    with (
        patch.object(
            service, "_get_root_cert", new_callable=AsyncMock, return_value=fake_cert
        ),
        patch("app.fido2.services.mds_service.httpx.AsyncClient") as mock_client_cls,
        patch(
            "app.fido2.services.mds_service.asyncio.to_thread",
            new_callable=AsyncMock,
            return_value=parsed_data,
        ),
    ):
        mock_response = MagicMock()
        mock_response.raise_for_status = MagicMock()
        mock_response.content = fake_blob
        mock_client = AsyncMock()
        mock_client.__aenter__ = AsyncMock(return_value=mock_client)
        mock_client.__aexit__ = AsyncMock(return_value=False)
        mock_client.get = AsyncMock(return_value=mock_response)
        mock_client_cls.return_value = mock_client

        await service._refresh()

    assert service._metadata == parsed_data
    redis.set.assert_called_once_with(
        RedisKeys.FIDO2_MDS_METADATA,
        json.dumps(parsed_data),
        ex=REDIS_MDS_TTL,
    )


@pytest.mark.asyncio
async def test_refresh_keeps_existing_data_on_failure():
    """If the download fails, the in-memory table should remain unchanged."""
    service = FIDO2MetadataService()
    service._metadata = {SAMPLE_AAGUID: SAMPLE_METADATA}
    service._redis = AsyncMock()

    with patch.object(
        service,
        "_get_root_cert",
        new_callable=AsyncMock,
        side_effect=Exception("network error"),
    ):
        await service._refresh()

    # Data must be preserved
    assert service._metadata == {SAMPLE_AAGUID: SAMPLE_METADATA}


# ---------------------------------------------------------------------------
# Async tests: _get_root_cert
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_get_root_cert_loads_from_file_when_path_configured():
    """When FIDO2_MDS_CERT_PATH is set and the file exists, return file contents."""
    service = FIDO2MetadataService()
    cert_bytes = b"file-cert-bytes"

    with (
        patch("app.fido2.services.mds_service._mds_config") as mock_config,
        patch(
            "builtins.open",
            MagicMock(
                return_value=MagicMock(
                    __enter__=lambda s: MagicMock(read=lambda: cert_bytes),
                    __exit__=MagicMock(return_value=False),
                )
            ),
        ),
    ):
        mock_config.FIDO2_MDS_CERT_PATH = "/path/to/cert.crt"
        mock_config.FIDO2_GLOBALSIGN_ROOT_CERT_URL = (
            "https://secure.globalsign.com/cacert/root-r3.crt"
        )
        from unittest.mock import mock_open

        with patch("builtins.open", mock_open(read_data=cert_bytes)):
            cert = await service._get_root_cert()

    assert cert == cert_bytes


@pytest.mark.asyncio
async def test_get_root_cert_downloads_successfully():
    service = FIDO2MetadataService()
    expected_cert = b"downloaded-cert-bytes"

    with (
        patch("app.fido2.services.mds_service._mds_config") as mock_config,
        patch("app.fido2.services.mds_service.httpx.AsyncClient") as mock_client_cls,
    ):
        mock_config.FIDO2_MDS_CERT_PATH = None  # skip file path, force live download
        mock_config.FIDO2_GLOBALSIGN_ROOT_CERT_URL = GLOBALSIGN_ROOT_CERT_URL
        mock_response = MagicMock()
        mock_response.raise_for_status = MagicMock()
        mock_response.content = expected_cert
        mock_client = AsyncMock()
        mock_client.__aenter__ = AsyncMock(return_value=mock_client)
        mock_client.__aexit__ = AsyncMock(return_value=False)
        mock_client.get = AsyncMock(return_value=mock_response)
        mock_client_cls.return_value = mock_client

        cert = await service._get_root_cert()

    assert cert == expected_cert


@pytest.mark.asyncio
async def test_get_root_cert_raises_when_no_cert_path_and_download_fails():
    """With no cert file path and a failed download, _get_root_cert should raise."""
    service = FIDO2MetadataService()

    with (
        patch("app.fido2.services.mds_service._mds_config") as mock_config,
        patch("app.fido2.services.mds_service.httpx.AsyncClient") as mock_client_cls,
    ):
        mock_config.FIDO2_MDS_CERT_PATH = None
        mock_config.FIDO2_GLOBALSIGN_ROOT_CERT_URL = GLOBALSIGN_ROOT_CERT_URL
        mock_client = AsyncMock()
        mock_client.__aenter__ = AsyncMock(return_value=mock_client)
        mock_client.__aexit__ = AsyncMock(return_value=False)
        mock_client.get = AsyncMock(side_effect=Exception("Network unreachable"))
        mock_client_cls.return_value = mock_client

        with pytest.raises(Exception, match="Network unreachable"):
            await service._get_root_cert()


# ---------------------------------------------------------------------------
# Integration: module-level constants / embedded cert
# ---------------------------------------------------------------------------


def test_bundled_cert_file_is_valid_der():
    """The bundled cert file should be valid DER (starts with SEQUENCE tag 0x30)."""
    with open(_BUNDLED_GLOBALSIGN_CERT_PATH, "rb") as fh:
        cert = fh.read()
    assert cert[0:1] == b"\x30"
    assert len(cert) > 200  # reasonable minimum for a real cert


def test_mds_url_constants():
    assert MDS3_URL == "https://mds3.fidoalliance.org/"
    assert (
        GLOBALSIGN_ROOT_CERT_URL == "https://secure.globalsign.com/cacert/root-r3.crt"
    )
