"""Tests for the reference dictionary adapter."""
import pytest

from training.synthetic.reference_adapter import canonical_skills, is_in_dictionary


def test_known_skill_is_recognized():
    name = sorted(canonical_skills())[0]
    assert is_in_dictionary("skill", name) is True


def test_skill_alias_is_recognized():
    assert is_in_dictionary("skill", "guest service") is True


def test_nonsense_skill_is_not_recognized():
    assert is_in_dictionary("skill", "Zorbulating Quantum Llamas") is False


def test_known_and_unknown_certification():
    assert is_in_dictionary("certification", "TESDA Cookery NC II") is True
    assert is_in_dictionary("certification", "Galactic Bartending Diploma") is False


def test_canonical_skills_is_loaded():
    assert len(canonical_skills()) >= 90


def test_dictionary_entries_include_canonical_names():
    from training.synthetic.reference_adapter import dictionary_entries

    skills = dictionary_entries("skill")
    assert "Guest Relations" in skills
    assert "guest service" in skills  # an accepted alias
    certs = dictionary_entries("certification")
    assert "TESDA Cookery NC II" in certs
    assert "cookery nc ii" in certs  # an accepted alias


def test_unknown_kind_raises_value_error():
    with pytest.raises(ValueError):
        is_in_dictionary("job", "Bartender")  # type: ignore[arg-type]
