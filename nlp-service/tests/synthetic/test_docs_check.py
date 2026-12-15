"""Tests for the supporting-document checker."""
from training.synthetic.documents.check import (
    absent_violations,
    check_clean_render,
    missing_facts,
    normalize,
)
from tests.synthetic.test_docs_layouts import _draw


def _row(group="matched", tag="matched", fields=(), facts=None, resume_facts=None, style=None):
    return {
        "kind": "coe",
        "split": "train",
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
        "style": style or {},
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


def test_app_0012_year_false_positive_from_reference_and_issue_date():
    row = _row(
        group="discrepancy",
        tag="diploma_year_different",
        fields=("END_YEAR",),
        facts={
            "NAME": "Ximena Balagtas",
            "DEGREE": "BS in Hospitality Management",
            "SCHOOL": "Poblacion Polytechnic Institute",
            "END_YEAR": "2023",
        },
        resume_facts={
            "NAME": "Ximena M. Balagtas",
            "DEGREE": "BS in Hospitality Management",
            "SCHOOL": "Poblacion Polytechnic Institute",
            "END_YEAR": "2025",
        },
        style={
            "reference_no": "DIP-2025-5157",
            "issue_date": "2025-11-13",
            "date_style": "month_yyyy",
            "signatory": "Isidro Kalaw",
        },
    )
    extracted = (
        "Ximena Balagtas BS in Hospitality Management Poblacion Polytechnic Institute 2023 "
        "Reference No.: DIP-2025-5157 Issued on November 13, 2025 by Isidro Kalaw Registrar"
    )
    assert absent_violations(extracted, row) == []


def test_coe_end_false_positive_from_issue_date_form():
    row = _row(
        group="discrepancy",
        tag="coe_dates_shortened",
        fields=("END",),
        facts={
            "NAME": "Maria Santos Dela Cruz",
            "EMPLOYER": "Azure Palm Suites",
            "TITLE": "Front Desk Receptionist",
            "START": "Mar 2022",
            "END": "Dec 2024",
        },
        style={
            "reference_no": "COE-2025-9999",
            "issue_date": "2025-01-16",
            "date_style": "mon_yyyy",
            "signatory": "Aurelio Manansala",
        },
    )
    row["resume_facts"] = dict(row["resume_facts"]) | {"END": "Jan 2025"}
    extracted = (
        "Maria Santos Dela Cruz Azure Palm Suites Front Desk Receptionist Mar 2022 Dec 2024 "
        "Reference No.: COE-2025-9999 Issued on 16 Jan 2025 Aurelio Manansala Registrar"
    )
    assert absent_violations(extracted, row) == []


def _credential_row(tag, fields, doc_cert, resume_cert, doc_issuer, resume_issuer):
    return _row(
        group="discrepancy",
        tag=tag,
        fields=fields,
        facts={
            "NAME": "Maria Santos Dela Cruz",
            "CERTIFICATION": doc_cert,
            "ISSUER": doc_issuer,
            "YEAR": "2021",
        },
        resume_facts={
            "NAME": "Maria Santos Dela Cruz",
            "CERTIFICATION": resume_cert,
            "ISSUER": resume_issuer,
            "YEAR": "2021",
        },
    )


def test_nc_level_inside_longer_token_string_is_not_the_resume_value():
    row = _credential_row(
        "credential_level_different",
        ("CERTIFICATION",),
        "TESDA Housekeeping NC III",
        "TESDA Housekeeping NC II",
        "TESDA",
        "TESDA",
    )
    extracted = "completed TESDA Housekeeping NC III issued by TESDA in 2021"
    assert absent_violations(extracted, row) == []


def test_year_inside_longer_number_is_not_the_resume_value():
    row = _row(
        group="discrepancy",
        tag="diploma_year_different",
        fields=("END_YEAR",),
        facts={"NAME": "Maria Santos Dela Cruz", "END_YEAR": "2023"},
        resume_facts={"NAME": "Maria Santos Dela Cruz", "END_YEAR": "2025"},
    )
    assert absent_violations("Record 12025 closed in 2023", row) == []


def test_issuer_inside_certification_name_is_not_an_issuer_violation():
    row = _credential_row(
        "credential_issuer_different",
        ("ISSUER",),
        "TESDA Electrical Installation and Maintenance NC II",
        "TESDA Electrical Installation and Maintenance NC II",
        "Ilocos Culinary Training House",
        "TESDA",
    )
    extracted = (
        "satisfied the requirements for TESDA Electrical Installation and "
        "Maintenance NC II. Instruction came from Ilocos Culinary Training House."
    )
    assert absent_violations(extracted, row) == []


def test_whole_resume_certification_as_tokens_still_fails():
    row = _credential_row(
        "credential_level_different",
        ("CERTIFICATION",),
        "TESDA Housekeeping NC III",
        "TESDA Housekeeping NC II",
        "TESDA",
        "TESDA",
    )
    extracted = "completed TESDA Housekeeping NC II issued by TESDA"
    assert absent_violations(extracted, row) == ["TESDA Housekeeping NC II"]
