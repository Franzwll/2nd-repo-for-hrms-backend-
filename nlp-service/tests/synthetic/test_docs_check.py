"""Tests for the supporting-document checker."""
from training.synthetic.documents.check import (
    absent_violations,
    check_clean_render,
    missing_facts,
    normalize,
)
from tests.synthetic.test_docs_layouts import _draw


def _row(group="matched", tag="matched", fields=(), facts=None, resume_facts=None):
    return {
        "kind": "coe",
        "facts": facts
        or {
            "NAME": "Maria Santos Dela Cruz",
            "EMPLOYER": "Azure Palm Suites",
            "TITLE": "Front Desk Receptionist",
            "START": "Mar 2022",
            "END": "May 2024",
        },
        "resume_facts": resume_facts
        or {
            "NAME": "Maria Santos Dela Cruz",
            "EMPLOYER": "Azure Palm Suites",
            "TITLE": "Front Desk Receptionist",
            "START": "Mar 2022",
            "END": "May 2024",
        },
        "mutation": {"tag": tag, "group": group, "fields": list(fields)},
    }


def test_missing_fact_is_reported():
    row = _row()
    extracted = "Maria Santos Dela Cruz worked at Azure Palm Suites as Front Desk Receptionist"
    assert missing_facts(extracted, row) == ["Mar 2022", "May 2024"]


def test_case_and_whitespace_differences_are_ignored():
    row = _row()
    extracted = (
        "MARIA   SANTOS\nDELA CRUZ worked at azure palm suites "
        "as Front Desk Receptionist from Mar 2022 to May 2024."
    )
    assert missing_facts(extracted, row) == []
    assert normalize("  A\n  B\tC ") == "a b c"


def test_discrepancy_with_the_resume_value_still_present_is_a_violation():
    row = _row(
        group="discrepancy",
        tag="coe_employer_different",
        fields=("EMPLOYER",),
        facts={
            "NAME": "Maria Santos Dela Cruz",
            "EMPLOYER": "Solstice Urban Hotel",
            "TITLE": "Front Desk Receptionist",
            "START": "Mar 2022",
            "END": "May 2024",
        },
    )
    extracted = "Maria Santos Dela Cruz worked at Azure Palm Suites and Solstice Urban Hotel."
    assert absent_violations(extracted, row) == ["Azure Palm Suites"]


def test_matched_document_must_contain_first_and_last_name():
    row = _row()
    extracted = "Maria worked at Azure Palm Suites from Mar 2022 to May 2024."
    assert "Cruz" in missing_facts(extracted, row)


def test_name_mutation_requires_the_resume_last_name_to_be_absent():
    row = _row(
        group="unable",
        tag="name_garbled",
        fields=("NAME",),
        facts={
            "NAME": "Maria Santos Dlea Cruzz",
            "EMPLOYER": "Azure Palm Suites",
            "TITLE": "Front Desk Receptionist",
            "START": "Mar 2022",
            "END": "May 2024",
        },
    )
    extracted = "Maria Santos Dela Cruz worked at Azure Palm Suites."
    violations = absent_violations(extracted, row)
    assert any("cruz" in violation.casefold() for violation in violations)


def test_unclaimed_rows_have_no_absence_rules():
    row = _row(group="unclaimed", tag="unclaimed_extra", fields=())
    extracted = "Maria Santos Dela Cruz Azure Palm Suites Mar 2022 May 2024"
    assert absent_violations(extracted, row) == []


def test_check_clean_render_on_real_layout_pdf():
    data, row, _facts = _draw("coe", "coe_plain", "train")
    row = dict(row)
    row["mutation"] = {"tag": "matched", "group": "matched", "fields": []}
    row["resume_facts"] = dict(row["facts"])
    result = check_clean_render(data, row)
    assert result == {"missing": [], "violations": []}
