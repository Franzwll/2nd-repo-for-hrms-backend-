"""Typed wrappers for the NLP service contract (see docs/synthetic-evaluation-contract.md)."""
from __future__ import annotations

from dataclasses import dataclass
import json
import mimetypes
from pathlib import Path

DECISION_TO_GT = {
    "PERFECT_FOR_THE_JOB": "PERFECT",
    "FIT_FOR_OTHER_JOB": "FIT_FOR_OTHER_JOB",
    "NOT_FITTED_TO_JOB": "NOT_FITTED",
    "INVALID_CREDENTIAL": "INVALID_CREDENTIAL",
}


@dataclass(frozen=True)
class ScoreResult:
    """Parsed /screening/score response."""

    success: bool
    processing_status: str | None
    decision: str | None
    match_score: float | None
    resume_match_score: float | None
    entities: tuple[tuple[str, str], ...]
    profile: dict
    validation: dict
    warnings: tuple[str, ...]
    stage_events: tuple
    error: str | None


@dataclass(frozen=True)
class VerifyResult:
    """Parsed /verification/supporting-document response."""

    verdict: str | None
    details: dict
    error: str | None


def _file_part(file_path: Path) -> tuple[str, bytes, str]:
    path = Path(file_path)
    mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    return path.name, path.read_bytes(), mime


def build_score_request(
    file_path: Path,
    requirements: dict,
    open_jobs: list,
    reference_data: dict | None = None,
    screening_settings: dict | None = None,
    document_verifications: list | None = None,
) -> tuple[dict, dict]:
    """Return (form data, files) for POST /screening/score, mirroring Laravel."""
    data = {
        "requirements": json.dumps(requirements or {}),
        "open_jobs": json.dumps(list(open_jobs or [])),
    }
    if reference_data:
        data["reference_data"] = json.dumps(reference_data)
    if screening_settings:
        data["screening_settings"] = json.dumps(screening_settings)
    if document_verifications:
        data["document_verifications"] = json.dumps(list(document_verifications))
    return data, {"file": _file_part(Path(file_path))}


def build_verify_request(
    file_path: Path,
    document_type: str,
    resume_profile: dict,
    reference_data: dict | None = None,
) -> tuple[dict, dict]:
    """Return (form data, files) for POST /verification/supporting-document."""
    data = {
        "doc_type": document_type,
        "resume_profile": json.dumps(resume_profile or {}),
    }
    if reference_data:
        data["reference_data"] = json.dumps(reference_data)
    return data, {"file": _file_part(Path(file_path))}


def build_reclassify_request(
    profile: dict,
    validation: dict,
    requirements: dict,
    open_jobs: list,
    document_verifications: list,
    screening_settings: dict | None = None,
    reference_data: dict | None = None,
) -> dict:
    """Return the JSON body for POST /screening/reclassify."""
    payload = {
        "profile": profile,
        "validation": validation,
        "requirements": requirements,
        "open_jobs": open_jobs,
        "document_verifications": document_verifications,
    }
    if screening_settings:
        payload["screening_settings"] = screening_settings
    if reference_data:
        payload["reference_data"] = reference_data
    return payload


def _failure_payload(status_code: int, body) -> tuple[dict, str]:
    if isinstance(body, dict) and isinstance(body.get("detail"), dict):
        payload = body["detail"]
        error = payload.get("error") or f"HTTP {status_code}"
        return payload, str(error)
    if isinstance(body, dict):
        error = body.get("error") or body.get("detail") or f"HTTP {status_code}"
        return body, str(error)
    if isinstance(body, str) and body:
        return {}, body
    return {}, f"HTTP {status_code}"


def parse_score_response(status_code: int, body: dict | None) -> ScoreResult:
    """Parse a /screening/score response body into a ScoreResult."""
    if status_code >= 400 or not isinstance(body, dict):
        payload, error = _failure_payload(status_code, body)
        return ScoreResult(
            success=False,
            processing_status=payload.get("processing_status"),
            decision=None,
            match_score=None,
            resume_match_score=None,
            entities=(),
            profile={},
            validation={},
            warnings=(),
            stage_events=tuple(payload.get("stage_events") or ()),
            error=error,
        )
    if body.get("success") is False:
        return ScoreResult(
            success=False,
            processing_status=body.get("processing_status"),
            decision=None,
            match_score=None,
            resume_match_score=None,
            entities=(),
            profile={},
            validation={},
            warnings=(),
            stage_events=tuple(body.get("stage_events") or ()),
            error=str(body.get("error") or f"HTTP {status_code}"),
        )
    entities = tuple(
        (str(entity.get("label")), str(entity.get("value")))
        for entity in body.get("entities") or []
        if isinstance(entity, dict) and entity.get("label")
    )
    warnings = tuple(
        str(warning)
        for warning in (body.get("text_extraction") or {}).get("warnings") or []
    )
    return ScoreResult(
        success=True,
        processing_status=body.get("processing_status"),
        decision=body.get("screening_status"),
        match_score=body.get("match_score"),
        resume_match_score=body.get("resume_match_score"),
        entities=entities,
        profile=body.get("profile") or {},
        validation=body.get("validation") or {},
        warnings=warnings,
        stage_events=tuple(body.get("stage_events") or ()),
        error=None,
    )


def parse_verify_response(status_code: int, body: dict | None) -> VerifyResult:
    """Parse a /verification/supporting-document response body."""
    if status_code >= 400 or not isinstance(body, dict):
        _payload, error = _failure_payload(status_code, body)
        return VerifyResult(verdict=None, details=body if isinstance(body, dict) else {}, error=error)
    return VerifyResult(
        verdict=body.get("verification_status"),
        details=body,
        error=str(body["error"]) if body.get("error") else None,
    )
