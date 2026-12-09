"""Tests for formatting and contact validation helpers."""
from datetime import date
import random

import pytest

from training.synthetic.formatting import (
    break_email,
    break_phone,
    format_date,
    format_name,
    is_valid_email,
    is_valid_phone,
    make_email,
    make_phone,
)


def test_format_date_variants():
    d = date(2021, 2, 1)
    assert [format_date(d, f) for f in ("mon_yyyy", "month_yyyy", "mm_yyyy", "iso")] == [
        "Feb 2021",
        "February 2021",
        "02/2021",
        "2021-02",
    ]
    assert format_date(None, "iso") == "Present"


def test_format_name_variants():
    got = [
        format_name("Maria Cristina", "Dizon", "Villanueva", f)
        for f in ("first_mi_last", "first_middle_last", "last_comma_first_mi", "first_last")
    ]
    assert got == [
        "Maria Cristina D. Villanueva",
        "Maria Cristina Dizon Villanueva",
        "Villanueva, Maria Cristina D.",
        "Maria Cristina Villanueva",
    ]


def test_made_values_are_valid_and_broken_values_are_not():
    for seed in range(50):
        rng = random.Random(seed)
        phone = make_phone(rng)
        email = make_email("Ana", "Cruz", rng)
        assert is_valid_phone(phone) and is_valid_email(email)
        assert email.endswith("@example.com")
        assert not is_valid_phone(break_phone(phone, rng))
        assert not is_valid_email(break_email(email, rng))
        enye_email = make_email("Niño", "Peña", rng)
        assert enye_email.isascii() and is_valid_email(enye_email)


def test_unknown_formats_raise_value_error():
    with pytest.raises(ValueError):
        format_date(date(2021, 2, 1), "dd_mm_yyyy")
    with pytest.raises(ValueError):
        format_name("Ana", "B", "Cruz", "unknown")
