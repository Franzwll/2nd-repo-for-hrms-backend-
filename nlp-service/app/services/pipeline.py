"""End-to-end screening pipeline orchestration shared by file and text endpoints."""
import time
from typing import Dict, List, Optional

from app import config
from app.services import (
    credential_verification,
    entity_extraction,
    matching,
    preprocessing,
    profile_builder,
    reference_data,
    screening,
)
from app.services.text_extraction import ExtractionError, extract_text


def analyze_resume_text(
    raw_text: str,
    requirements: Optional[Dict],
    open_jobs: Optional[List[Dict]],
    reference_override: Optional[Dict[str, Dict[str, List[str]]]] = None,
    screening_settings: Optional[Dict] = None,
    document_verifications: Optional[List[Dict]] = None,
) -> Dict:
    started = time.perf_counter()
    stage_events: List[Dict] = [
        {"stage": "extract", "status": "ok", "duration_ms": 0, "detail": {"method": "text"}},
    ]
    extractor = entity_extraction.get_extractor()
    _t = time.perf_counter()
    cleaned = preprocessing.preprocess(raw_text)
    text = cleaned["cleaned_text"]
    stage_events.append({
        "stage": "preprocess", "status": "ok",
        "duration_ms": int((time.perf_counter() - _t) * 1000),
        "detail": {"original_length": len(raw_text or ""), "cleaned_length": len(text or "")},
    })
    _t = time.perf_counter()

    references = reference_data.effective_references(reference_override)
    extraction = extractor.extract(text, reference_override)
    profile = profile_builder.build_profile(extraction, references)
    parsed_requirements = matching.parse_requirements(requirements or {}, references)

    validation = profile_builder.validate(
        profile,
        parsed_requirements["required_information"],
        malformed_emails=extraction.get("emails_malformed", []),
    )
    validation = profile_builder.analyze_with_certifications(
        profile,
        validation,
        parsed_requirements["required_certifications"],
        references[2],
    )

    # Perform automated credential verification
    verification = credential_verification.verify_credentials(profile, extraction)
    validation["credential_verification"] = verification

    # If 3+ WARNING flags are present, escalate to INVALID_CREDENTIAL
    if verification.get("escalate_invalid"):
        validation["credential_issues"].append({
            "type": "CREDENTIAL_VERIFICATION_CONCERN",
            "detail": (
                f"Resume triggered {verification['warning_count']} high-risk credential verification warning(s): "
                + "; ".join(f["detail"] for f in verification["flags"] if f.get("severity") == "WARNING")
            ),
            "note": "Internal timeline or credential coherence check failed. Requires HR manual review.",
        })

    # Merge verification flags into review_flags using the same object shape
    # profile_builder.validate() emits ({type, detail, note}).
    review_flags = validation.setdefault("review_flags", [])
    for flag in verification.get("flags", []):
        entry = {
            "type": "CREDENTIAL_VERIFICATION",
            "severity": flag.get("severity"),
            "detail": flag.get("detail"),
            "note": (
                f"Automated credential check '{str(flag.get('check', '')).replace('_', ' ')}'; "
                "flagged for manual review only."
            ),
        }
        duplicate = any(
            isinstance(existing, dict)
            and existing.get("type") == entry["type"]
            and existing.get("detail") == entry["detail"]
            for existing in review_flags
        )
        if not duplicate:
            review_flags.append(entry)

    # A years-of-experience figure with no dated employment behind it is a
    # claim, not evidence, so HR sees it flagged instead of trusting it.
    if extraction.get("experience_source") == "claimed_phrase":
        review_flags.append({
            "type": "UNVERIFIED_EXPERIENCE_CLAIM",
            "detail": (
                f"{extraction.get('estimated_years_experience')} years of experience claimed in the "
                "resume text, with no dated employment history to confirm it."
            ),
            "note": "Claim kept as-is; flagged for manual review only.",
        })

    from collections import Counter

    stage_events.append({
        "stage": "entities", "status": "ok",
        "duration_ms": int((time.perf_counter() - _t) * 1000),
        "detail": {
            "entity_counts": dict(Counter(e.get("label") for e in extraction.get("entities", []))),
            "sections_detected": extraction.get("sections_detected") or [],
        },
    })

    classification = screening.full_classification(
        profile, validation, parsed_requirements, open_jobs, screening_settings,
        document_verifications=document_verifications, references=references,
    )
    _timings = classification.pop("_stage_timings", {"match_ms": 0, "score_ms": 0})
    stage_events.append({
        "stage": "match", "status": "ok",
        "duration_ms": int(_timings.get("match_ms", 0)),
        "detail": {"title": parsed_requirements.get("title")},
    })
    stage_events.append({
        "stage": "score", "status": "ok",
        "duration_ms": int(_timings.get("score_ms", 0)),
        "detail": {
            "score": classification["match_score"],
            "screening_status": classification["screening_status"],
        },
    })

    return {
        "stage_events": stage_events,
        "success": True,
        "profile": profile,
        "entities": extraction["entities"],
        "sections_detected": extraction["sections_detected"],
        "estimated_years_experience": extraction.get("estimated_years_experience"),
        "validation": {
            "missing_information": validation["missing_information"],
            "invalid_format": validation["invalid_format"],
            "skill_analysis": validation["skill_analysis"],
            "job_role_analysis": validation["job_role_analysis"],
            "credential_analysis": validation.get("credential_analysis", []),
            "credential_issues": validation["credential_issues"],
            "credential_verification": validation.get("credential_verification", {}),
            "review_flags": validation.get("review_flags", []),
        },
        "requirements_applied": {
            key: value for key, value in parsed_requirements.items()
        },
        "match_score": classification["match_score"],
        "resume_match_score": classification.get("resume_match_score", classification["match_score"]),
        "document_verification": classification.get("document_verification"),
        "score_breakdown": classification["score_breakdown"],
        "screening_status": classification["screening_status"],
        "screening_reasons": classification["reasons"],
        "matched_summary": classification.get("matched_summary"),
        "alternative_job": classification.get("alternative_job"),
        "mandatory_requirements_met": classification["mandatory_requirements_met"],
        "model_info": extractor.model_info,
        "_timing_seconds": round(time.perf_counter() - started, 4),
    }


def analyze_resume_file(
    path,
    filename: str,
    requirements: Optional[Dict],
    open_jobs: Optional[List[Dict]],
    reference_override: Optional[Dict[str, Dict[str, List[str]]]] = None,
    screening_settings: Optional[Dict] = None,
    document_verifications: Optional[List[Dict]] = None,
) -> Dict:
    _t_extract = time.perf_counter()
    try:
        extraction_meta = extract_text(path, filename)
    except ExtractionError as exc:
        return {
            "success": False,
            "processing_status": exc.status,
            "error": str(exc),
            "file": {"name": filename},
            "stage_events": [{
                "stage": "extract", "status": "failed",
                "duration_ms": int((time.perf_counter() - _t_extract) * 1000),
                "detail": {"error": str(exc)},
            }],
        }
    _extract_ms = int((time.perf_counter() - _t_extract) * 1000)

    result = analyze_resume_text(
        extraction_meta["text"], requirements, open_jobs, reference_override,
        screening_settings, document_verifications,
    )

    warnings = list(extraction_meta.get("warnings") or [])
    unrecognized = result["validation"]["skill_analysis"]["unrecognized"] + \
        result["validation"]["job_role_analysis"]["unrecognized"]
    missing = result["validation"]["missing_information"]
    invalid = result["validation"]["invalid_format"]

    verification = result["validation"].get("credential_verification") or {}
    has_warn = verification.get("warning_count", 0) > 0

    if not missing and not invalid and not unrecognized and not warnings and not has_warn:
        processing_status = config.STATUS_PROCESSED
    else:
        processing_status = config.STATUS_PARTIALLY_PROCESSED

    # Replace the placeholder text-mode extract event with the real one.
    for _event in result.get("stage_events", []):
        if _event.get("stage") == "extract":
            _event.update({
                "duration_ms": _extract_ms,
                "detail": {
                    "method": extraction_meta.get("method"),
                    "pages": extraction_meta.get("pages"),
                    "extension": extraction_meta.get("extension"),
                    "character_count": len(extraction_meta["text"]),
                },
            })
            break

    result.update({
        "processing_status": processing_status,
        "text_extraction": {
            "method": extraction_meta["method"],
            "pages": extraction_meta.get("pages"),
            "extension": extraction_meta.get("extension"),
            "original_length": None,
            "character_count": len(extraction_meta["text"]),
            "warnings": warnings,
        },
        "parsed_successfully": True,
    })
    return result
