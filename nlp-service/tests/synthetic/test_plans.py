"""Tests for split, style, and rendering plan assignment."""
from collections import Counter
import random

from training.synthetic.catalog import (
    DEV_LAYOUTS,
    DOCX_ONLY_LAYOUTS,
    FORMAT_WEIGHTS,
    HELD_OUT_STYLE,
    TEST_LAYOUTS,
    TRAIN_LAYOUTS,
)
from training.synthetic.plans import assign_rendering, assign_splits, sample_style


def test_split_counts():
    rng = random.Random(42)
    splits_300 = assign_splits(300, rng)
    assert Counter(splits_300) == {"train": 210, "dev": 30, "test": 60}
    assert assign_splits(0, rng) == []
    assert len(assign_splits(3, rng)) == 3


def test_layouts_never_cross_splits():
    rng = random.Random(7)
    train_seen = {assign_rendering(rng, "train").layout for _ in range(500)}
    dev_seen = {assign_rendering(rng, "dev").layout for _ in range(500)}
    test_seen = {assign_rendering(rng, "test").layout for _ in range(500)}

    assert train_seen == set(TRAIN_LAYOUTS)
    assert dev_seen == set(DEV_LAYOUTS)
    assert test_seen == set(TEST_LAYOUTS)
    assert train_seen.isdisjoint(dev_seen)
    assert train_seen.isdisjoint(test_seen)
    assert dev_seen.isdisjoint(test_seen)


def test_docx_textboxes_only_with_docx():
    rng = random.Random(11)
    plans = [assign_rendering(rng, "train") for _ in range(1000)]
    textbox_plans = [p for p in plans if p.layout in DOCX_ONLY_LAYOUTS]
    assert textbox_plans
    assert all(p.file_format == "docx" and p.file_extension == "docx" for p in textbox_plans)


def test_format_mix_is_close_to_weights():
    rng = random.Random(22)
    counts = Counter(assign_rendering(rng, "train").file_format for _ in range(5000))
    for fmt, target_weight in FORMAT_WEIGHTS.items():
        share = counts[fmt] / 5000
        assert abs(share - target_weight) <= 0.03


def test_heic_is_only_a_phone_photo_extension():
    rng = random.Random(33)
    plans = [assign_rendering(rng, split) for split in ("train", "dev", "test") for _ in range(500)]
    heic_plans = [p for p in plans if p.file_extension == "heic"]
    assert heic_plans
    assert all(p.file_format == "phone_photo" for p in heic_plans)


def test_held_out_style_only_in_test():
    rng = random.Random(44)
    for split in ("train", "dev"):
        for _ in range(300):
            s = sample_style(rng, split)
            assert (s.tone, s.typo_level) != HELD_OUT_STYLE

    test_styles = [sample_style(rng, "test") for _ in range(100)]
    assert any((s.tone, s.typo_level) == HELD_OUT_STYLE for s in test_styles)
