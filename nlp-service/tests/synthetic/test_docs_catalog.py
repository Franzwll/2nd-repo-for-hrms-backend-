"""Tests for the supporting-document catalog pools and presets."""
import json
from pathlib import Path

from training.synthetic.documents.doc_catalog import (
    DEGREE_ABBREVIATIONS,
    DOC_FORMAT_WEIGHTS,
    DOC_KINDS,
    DOC_LAYOUT_POOLS,
    DOC_QUALITY_WEIGHTS,
    DOC_TITLES,
    FICTIONAL_ISSUERS,
    FORBIDDEN_PHRASES,
    LANGUAGE_MIXES,
    LETTERHEAD_STREETS,
    PHOTO_EXTENSION_WEIGHTS,
    SCORER_TYPE,
    SIGNATORIES,
    TONES,
    TOR_SUBJECTS,
)

SPLITS = ("train", "dev", "test")


def test_layout_pools_are_disjoint_across_splits_for_every_kind():
    for kind in DOC_KINDS:
        pools = DOC_LAYOUT_POOLS[kind]
        assert set(pools) == set(SPLITS)
        seen: set[str] = set()
        for split in SPLITS:
            presets = pools[split]
            assert len(presets) == len(set(presets))
            assert presets
            assert not (seen & set(presets))
            seen |= set(presets)


def test_every_kind_has_a_preset_in_every_split():
    for kind in DOC_KINDS:
        for split in SPLITS:
            assert DOC_LAYOUT_POOLS[kind][split]


def test_signatory_pools_disjoint_and_have_titles_for_each_kind():
    assert set(SIGNATORIES) == set(SPLITS)
    seen: set[str] = set()
    for split in SPLITS:
        signatories = SIGNATORIES[split]
        assert len(signatories) >= 4
        names = [s.name for s in signatories]
        assert len(names) == len(set(names))
        assert not (seen & set(names))
        seen |= set(names)
        for signatory in signatories:
            assert set(signatory.title_by_kind) == set(DOC_KINDS)
            assert all(signatory.title_by_kind[kind] for kind in DOC_KINDS)


def test_signatory_names_never_match_an_applicant_full_name():
    profiles_path = Path(__file__).resolve().parents[2] / "data" / "synthetic" / "profiles.jsonl"
    if not profiles_path.exists():
        return
    full_names = {
        json.loads(line)["person"]["full_name"]
        for line in profiles_path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    }
    for split in SPLITS:
        for signatory in SIGNATORIES[split]:
            assert signatory.name not in full_names


EXPECTED_DEGREE_ABBREVIATIONS = {
    "Senior High School Diploma (TVL - Home Economics)": "SHS TVL-HE",
    "Senior High School Diploma (ABM Strand)": "SHS ABM",
    "Senior High School Diploma (GAS Strand)": "SHS GAS",
    "BS in Hospitality Management": "BSHM",
    "BS in Tourism Management": "BSTM",
    "BS in Hotel and Restaurant Administration": "BSHRA",
    "BS in Business Administration": "BSBA",
    "BS in Accountancy": "BSA",
    "BS in Psychology": "BS Psych",
    "BA in Communication Arts": "BA Comm",
    "BS in Information Technology": "BSIT",
    "BS in Elementary Education": "BSEEd",
}

INVENTED_DEGREES = (
    "Certificate in Hospitality Operations",
    "Diploma in Commercial Cookery & Stewarding",
    "Certificate in Building Trades & Maintenance",
    "Associate in Hotel and Restaurant Management",
    "Associate in Tourism and Front Office Operations",
    "Associate in Industrial Facility Technology",
)


def test_degree_abbreviations_are_only_the_real_acronyms():
    assert DEGREE_ABBREVIATIONS == EXPECTED_DEGREE_ABBREVIATIONS
    assert len(set(DEGREE_ABBREVIATIONS.values())) == len(DEGREE_ABBREVIATIONS)
    for degree in INVENTED_DEGREES:
        assert degree not in DEGREE_ABBREVIATIONS


def test_weights_sum_to_one():
    for weights in (
        DOC_FORMAT_WEIGHTS,
        DOC_QUALITY_WEIGHTS,
        PHOTO_EXTENSION_WEIGHTS,
    ):
        assert abs(sum(weights.values()) - 1.0) < 1e-9


def test_tor_subjects_are_fictional_and_well_formed():
    assert len(TOR_SUBJECTS) >= 8
    codes = [code for code, _, _ in TOR_SUBJECTS]
    assert len(codes) == len(set(codes))
    for code, title, units in TOR_SUBJECTS:
        assert code and title
        assert isinstance(units, int) and units > 0


def test_catalog_text_has_no_forbidden_official_phrases():
    def strings(value):
        if isinstance(value, str):
            yield value
        elif isinstance(value, dict):
            for key, item in value.items():
                yield from strings(key)
                yield from strings(item)
        elif isinstance(value, (tuple, list, set, frozenset)):
            for item in value:
                yield from strings(item)
        elif hasattr(value, "__dict__"):
            for item in vars(value).values():
                yield from strings(item)
        elif hasattr(value, "name"):
            yield value.name
            for item in value.title_by_kind.values():
                yield item

    catalog_values = (
        DOC_KINDS,
        SCORER_TYPE,
        TONES,
        LANGUAGE_MIXES,
        DOC_LAYOUT_POOLS,
        DOC_FORMAT_WEIGHTS,
        DOC_QUALITY_WEIGHTS,
        PHOTO_EXTENSION_WEIGHTS,
        SIGNATORIES,
        FICTIONAL_ISSUERS,
        DEGREE_ABBREVIATIONS,
        TOR_SUBJECTS,
        DOC_TITLES,
        LETTERHEAD_STREETS,
    )
    lowered = [text.lower() for value in catalog_values for text in strings(value)]
    for phrase in FORBIDDEN_PHRASES:
        assert not any(phrase in text for text in lowered), phrase


def test_catalog_weights_and_kind_maps_are_complete():
    assert DOC_KINDS == ("diploma", "tor", "credential", "coe")
    assert set(SCORER_TYPE) == set(DOC_KINDS)
    assert SCORER_TYPE["diploma"] == SCORER_TYPE["tor"] == "Certificate"
    assert SCORER_TYPE["credential"] == "Credential"
    assert SCORER_TYPE["coe"] == "COE"
    assert set(DOC_TITLES) == set(DOC_KINDS)
    assert TONES == ("formal", "warm", "terse")
    assert LANGUAGE_MIXES == ("english", "filipino_english")
    assert FICTIONAL_ISSUERS
    assert LETTERHEAD_STREETS
