"""Tests for the evaluation run orchestrator and CLI."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from training.synthetic.catalog import JOBS
from training.synthetic.documents.doc_catalog import SIGNATORIES
from training.synthetic.evaluation.cases import EvalCase, EvalDocument, load_eval_cases
from training.synthetic.evaluation.client import CallRecord
from training.synthetic.evaluation.runner import oracle_profile, run_cases, service_fingerprint
from training.synthetic import evaluate as cli
from training.synthetic.evaluation import runner as runner_module

DATA_DIR = Path(__file__).resolve().parents[2] / "data" / "synthetic"


def _case(tmp_path: Path, applicant_id: str = "app_0001", split: str = "train") -> EvalCase:
    resume = tmp_path / f"{applicant_id}.pdf"
    resume.write_bytes(b"%PDF-resume")
    doc_path = tmp_path / f"{applicant_id}-coe.pdf"
    doc_path.write_bytes(b"%PDF-doc")
    return EvalCase(
        applicant_id=applicant_id,
        split=split,
        resume_path=resume,
        resume_format="native_pdf",
        resume_layout="single_column",
        resume_quality="clean",
        job_id="front_desk",
        requirements={"title": "Front Desk Receptionist"},
        open_jobs=[],
        gt_outcome_resume_only="PERFECT_FOR_THE_JOB",
        gt_outcome_with_documents="PERFECT_FOR_THE_JOB",
        gt_qualification_level="qualified",
        gt_defects=(),
        gt_trap_tags=(),
        gt_gaps={},
        text="resume text",
        spans=(),
        skills=(),
        facts={
            "name": "Maria Dela Cruz",
            "education": [{"degree": "BSHM", "school": "Bayview"}],
            "job_titles": ["Front Desk Receptionist"],
            "certifications": [{"name": "Housekeeping NC II"}],
            "skills": ["front desk operations"],
        },
        documents=(
            EvalDocument(
                doc_id=f"{applicant_id}-coe-1",
                kind="coe",
                scorer_type="COE",
                path=doc_path,
                expected_verdict="VERIFIED",
                strength="firm",
                mutation_tag="matched",
                group="matched",
                claim_ref={"kind": "experience", "index": 0},
                file_format="native_pdf",
                quality_applied="clean",
            ),
            EvalDocument(
                doc_id=f"{applicant_id}-credential-2",
                kind="credential",
                scorer_type="Credential",
                path=doc_path,
                expected_verdict="VERIFIED",
                strength="firm",
                mutation_tag="matched",
                group="matched",
                claim_ref={"kind": "certification", "index": 0},
                file_format="native_pdf",
                quality_applied="clean",
            ),
        ),
        missing_claims=(),
        applicant_name="Maria Dela Cruz",
    )


def _record(call, body=None, ok=True, status=200, error_kind=None):
    return CallRecord(
        call=call,
        status_code=status,
        ok=ok,
        error_kind=error_kind,
        latency_s=0.01,
        body=body if body is not None else {"success": True},
        raw_text=None,
    )


class FakeClient:
    def __init__(self, score_fail_ids=(), score_raise_ids=()):
        self.calls: list[tuple] = []
        self.verify_profiles: list[dict] = []
        self.score_fail_ids = set(score_fail_ids)
        self.score_raise_ids = set(score_raise_ids)

    def health(self):
        return {"status": "ok", "model_info": {"tesseract_available": True}}

    def score(self, case, settings=None, document_verifications=None):
        self.calls.append(("score", case.applicant_id))
        assert settings == {
            "weights": {"skills": 40, "experience": 30, "education": 20, "certifications": 10},
            "passing_score": 75,
            "required_skills_coverage_min": 0.6,
        }
        if case.applicant_id in self.score_raise_ids:
            raise RuntimeError("boom")
        if case.applicant_id in self.score_fail_ids:
            return _record(
                "score",
                body={"detail": {"success": False, "error": "extract failed"}},
                ok=False,
                status=422,
                error_kind="http_error",
            )
        return _record(
            "score",
            body={
                "success": True,
                "screening_status": "PERFECT_FOR_THE_JOB",
                "match_score": 90.0,
                "resume_match_score": 90.0,
                "profile": {"name": "Service Extracted Name"},
                "validation": {"missing_information": []},
            },
        )

    def verify(self, case, doc, resume_profile):
        self.calls.append(("verify", doc.doc_id))
        self.verify_profiles.append(resume_profile)
        return _record("verify", body={"verification_status": "VERIFIED", "checks": {}, "summary": "ok"})

    def reclassify(self, case, profile, validation, document_verifications, screening_settings=None, reference_data=None):
        self.calls.append(("reclassify", case.applicant_id))
        return _record(
            "reclassify",
            body={"success": True, "screening_status": "PERFECT_FOR_THE_JOB", "match_score": 91.0},
        )


def _read_rows(path: Path) -> list[dict]:
    rows = []
    for line in path.read_text(encoding="utf-8").splitlines():
        try:
            rows.append(json.loads(line))
        except ValueError:
            continue
    return rows


def test_flow_order_is_score_verify_each_document_then_reclassify(tmp_path):
    client = FakeClient()
    summary = run_cases(
        [_case(tmp_path)], client, tmp_path / "run", {"run_id": "t", "profile_source": "service"},
        out=lambda message: None,
    )
    assert client.calls == [
        ("score", "app_0001"),
        ("verify", "app_0001-coe-1"),
        ("verify", "app_0001-credential-2"),
        ("reclassify", "app_0001"),
    ]
    assert summary.applicants == 1
    rows = _read_rows(tmp_path / "run" / "responses.jsonl")
    assert rows[0]["record"] == "header"
    assert rows[1]["score"]["body"]["screening_status"] == "PERFECT_FOR_THE_JOB"
    assert [v["doc_id"] for v in rows[1]["verifications"]] == [
        "app_0001-coe-1",
        "app_0001-credential-2",
    ]


def test_failed_score_skips_later_stages_and_run_continues(tmp_path):
    client = FakeClient(score_fail_ids={"app_0001"})
    cases = [_case(tmp_path, "app_0001"), _case(tmp_path, "app_0002")]
    run_cases(cases, client, tmp_path / "run", {"run_id": "t"}, out=lambda message: None)
    assert ("verify", "app_0001-coe-1") not in client.calls
    assert ("score", "app_0002") in client.calls
    rows = _read_rows(tmp_path / "run" / "responses.jsonl")
    assert rows[1]["reclassify"] is None
    assert rows[1]["verifications"] == []
    assert rows[2]["reclassify"] is not None


def test_resume_skips_done_applicants_and_ignores_a_half_line(tmp_path):
    out_dir = tmp_path / "run"
    run_cases([_case(tmp_path, "app_0001")], FakeClient(), out_dir, {"run_id": "t"}, out=lambda message: None)
    with (out_dir / "responses.jsonl").open("a", encoding="utf-8") as handle:
        handle.write("{half-written")
    client = FakeClient()
    summary = run_cases(
        [_case(tmp_path, "app_0001"), _case(tmp_path, "app_0002")],
        client,
        out_dir,
        {"run_id": "t"},
        out=lambda message: None,
        resume=True,
    )
    assert summary.skipped == 1
    assert client.calls == [
        ("score", "app_0002"),
        ("verify", "app_0002-coe-1"),
        ("verify", "app_0002-credential-2"),
        ("reclassify", "app_0002"),
    ]


def test_one_exception_in_an_applicant_is_recorded_not_raised(tmp_path):
    client = FakeClient(score_raise_ids={"app_0001"})
    cases = [_case(tmp_path, "app_0001"), _case(tmp_path, "app_0002")]
    summary = run_cases(cases, client, tmp_path / "run", {"run_id": "t"}, out=lambda message: None)
    assert summary.applicants == 2
    rows = _read_rows(tmp_path / "run" / "responses.jsonl")
    assert "boom" in rows[1]["error"]
    assert rows[2]["reclassify"] is not None


def test_responses_contain_no_answer_key_fields(tmp_path):
    run_cases([_case(tmp_path)], FakeClient(), tmp_path / "run", {"run_id": "t"}, out=lambda message: None)
    rows = _read_rows(tmp_path / "run" / "responses.jsonl")

    def keys(obj):
        if isinstance(obj, dict):
            for key, value in obj.items():
                yield key
                yield from keys(value)
        elif isinstance(obj, list):
            for value in obj:
                yield from keys(value)

    all_keys = set()
    for row in rows:
        all_keys.update(keys(row))
    assert all_keys.isdisjoint(
        {
            "expected_verdict",
            "mutation_tag",
            "strength",
            "gt_outcome_resume_only",
            "gt_outcome_with_documents",
            "intended_outcome",
            "computed_outcome",
        }
    )


def test_oracle_profile_is_built_from_facts_only(tmp_path):
    case = _case(tmp_path)
    profile = oracle_profile(case)
    assert profile["personal_information"]["name"] == "Maria Dela Cruz"
    assert profile["education"] == case.facts["education"]
    assert profile["work_history"] == [{"title": "Front Desk Receptionist"}]
    assert not set(profile).intersection(
        {"expected_verdict", "mutation_tag", "strength", "gt_outcome_resume_only"}
    )


def _cli_fixture(tmp_path: Path, split: str = "train") -> Path:
    case = _case(tmp_path)
    (tmp_path / "files").mkdir(exist_ok=True)
    (tmp_path / "files" / "app_0001.pdf").write_bytes(b"%PDF-resume")
    (tmp_path / "doc_files" / "app_0001").mkdir(parents=True, exist_ok=True)
    (tmp_path / "doc_files" / "app_0001" / "app_0001-coe-1.pdf").write_bytes(b"%PDF-doc")
    (tmp_path / "doc_files" / "app_0001" / "app_0001-credential-2.pdf").write_bytes(b"%PDF-doc")

    def write(name, rows):
        (tmp_path / name).write_text(
            "".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8"
        )

    write("profiles.jsonl", [{"id": "app_0001", "person": {"full_name": "Maria Dela Cruz"}, "education": [], "experience": [{"title": "Front Desk Receptionist"}], "skills": [], "certifications": []}])
    write("ground_truth.jsonl", [{"id": "app_0001", "applied_job_id": JOBS[0].job_id, "computed_outcome": "PERFECT_FOR_THE_JOB", "qualification_level": "qualified", "gaps": {}, "defects": [], "trap_tags": [], "skills": [], "rendering": {"split": split}}])
    write("results.jsonl", [{"id": "app_0001", "status": "verified", "text": "t", "spans": []}])
    write("render_manifest.jsonl", [{"id": "app_0001", "status": "ok", "path": "app_0001.pdf", "layout": "single_column", "file_format": "native_pdf", "file_extension": "pdf", "quality_level": "clean"}])
    plan_rows = []
    for doc_id, kind in (("app_0001-coe-1", "coe"), ("app_0001-credential-2", "credential")):
        plan_rows.append(
            {
                "doc_id": doc_id,
                "applicant_id": "app_0001",
                "kind": kind,
                "scorer_type": "COE" if kind == "coe" else "Credential",
                "split": split,
                "layout": "coe_plain" if kind == "coe" else "cred_plain",
                "file_format": "native_pdf",
                "quality_level": "clean",
                "claim_ref": None,
                "mutation": {"tag": "matched", "group": "matched", "fields": []},
                "expected_verdict": "VERIFIED",
                "expectation_strength": "firm",
                "facts": {"NAME": "Maria Dela Cruz"},
                "resume_facts": {"NAME": "Maria Dela Cruz"},
            }
        )
    write("document_plan.jsonl", plan_rows)
    write("document_coverage.jsonl", [{"applicant_id": "app_0001", "split": split, "missing_claims": [], "with_documents_outcome": "PERFECT_FOR_THE_JOB"}])
    write("doc_manifest.jsonl", [
        {"doc_id": "app_0001-coe-1", "status": "ok", "path": "app_0001/app_0001-coe-1.pdf", "quality_level_applied": "clean"},
        {"doc_id": "app_0001-credential-2", "status": "ok", "path": "app_0001/app_0001-credential-2.pdf", "quality_level_applied": "clean"},
    ])
    write("skill_labels.jsonl", [{"record": "header", "dictionary_fingerprint": "fp123"}])
    return tmp_path


def _patch_client(monkeypatch, fake):
    monkeypatch.setattr(runner_module, "ServiceClient", lambda *args, **kwargs: fake)


def test_run_header_contains_commit_fingerprint_and_splits(tmp_path, monkeypatch):
    data_dir = _cli_fixture(tmp_path)
    _patch_client(monkeypatch, FakeClient())
    out_dir = tmp_path / "eval_runs"
    assert cli.main(["run", "--data-dir", str(data_dir), "--out-dir", str(out_dir), "--split", "train", "--run-id", "testrun"]) == 0
    rows = _read_rows(out_dir / "testrun" / "responses.jsonl")
    header = rows[0]
    assert header["record"] == "header"
    assert header["run_id"] == "testrun"
    assert header["profile_source"] == "service"
    assert header["dictionary_fingerprint"] == "fp123"
    assert header["splits"] == ["train"]
    assert "service_commit" in header
    assert "started_at" in header
    assert "library_versions" in header
    assert header["health"]["status"] == "ok"
    assert header["service_fingerprint"]
    assert header["service_file_count"] > 0
    assert "service_dirty" in header
    assert header["transport"] == "inprocess"
    assert header["service_url"] == "in-process (ASGI)"
    assert "tesseract_found" in header
    assert "tesseract_version" in header


def test_test_split_requires_allow_test_and_logs_the_run(tmp_path, monkeypatch):
    data_dir = _cli_fixture(tmp_path, split="test")
    _patch_client(monkeypatch, FakeClient())
    out_dir = tmp_path / "eval_runs"
    rc = cli.main(["run", "--data-dir", str(data_dir), "--out-dir", str(out_dir), "--split", "test", "--run-id", "testrun"])
    assert rc != 0
    assert not (out_dir / "testrun").exists()

    rc = cli.main(["run", "--data-dir", str(data_dir), "--out-dir", str(out_dir), "--split", "test", "--allow-test", "--run-id", "testrun"])
    assert rc == 0
    log_lines = (out_dir / "test_split_runs.log").read_text(encoding="utf-8").splitlines()
    assert len(log_lines) == 1
    entry = json.loads(log_lines[0])
    assert entry["run_id"] == "testrun"
    assert entry["applicants"] == 1


def test_report_refuses_mixed_profile_sources(tmp_path, monkeypatch):
    data_dir = _cli_fixture(tmp_path)
    _patch_client(monkeypatch, FakeClient())
    out_dir = tmp_path / "eval_runs"
    assert cli.main(["run", "--data-dir", str(data_dir), "--out-dir", str(out_dir), "--split", "train", "--run-id", "svc"]) == 0
    responses = out_dir / "svc" / "responses.jsonl"
    rows = _read_rows(responses)
    rows[1] = dict(rows[1]) | {"profile_source": "oracle"}
    responses.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")
    rc = cli.main(["report", "--run-dir", str(out_dir / "svc")])
    assert rc != 0


def test_service_fingerprint_stable_ignores_pycache_and_changes_with_content(tmp_path):
    app_dir = tmp_path / "app"
    app_dir.mkdir()
    (app_dir / "main.py").write_text("x = 1\n", encoding="utf-8")
    (app_dir / "sub").mkdir()
    (app_dir / "sub" / "svc.py").write_text("y = 2\n", encoding="utf-8")

    first, count = service_fingerprint(app_dir)
    assert count == 2
    assert service_fingerprint(app_dir) == (first, count)

    cache = app_dir / "__pycache__"
    cache.mkdir()
    (cache / "main.cpython-313.pyc").write_bytes(b"junk")
    assert service_fingerprint(app_dir) == (first, count)

    (app_dir / "main.py").write_text("x = 3\n", encoding="utf-8")
    changed, changed_count = service_fingerprint(app_dir)
    assert changed != first
    assert changed_count == count


def test_report_refuses_different_service_fingerprints(tmp_path, capsys):
    run_dir = tmp_path / "run"
    run_dir.mkdir()
    rows = [
        {
            "record": "header",
            "run_id": "r",
            "profile_source": "service",
            "service_fingerprint": "aaa111",
            "dictionary_fingerprint": "dict1",
        },
        {"applicant_id": "app_0001", "service_fingerprint": "bbb222"},
    ]
    (run_dir / "responses.jsonl").write_text(
        "".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8"
    )
    rc = cli.main(["report", "--run-dir", str(run_dir)])
    printed = capsys.readouterr().out
    assert rc != 0
    assert "aaa111" in printed
    assert "bbb222" in printed


def test_report_refuses_mixed_transports_unless_allowed(tmp_path, capsys):
    run_dir = tmp_path / "run"
    run_dir.mkdir()
    rows = [
        {"record": "header", "run_id": "r", "profile_source": "service", "transport": "inprocess"},
        {"applicant_id": "app_0001", "transport": "http"},
    ]
    (run_dir / "responses.jsonl").write_text(
        "".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8"
    )
    rc = cli.main(["report", "--run-dir", str(run_dir)])
    printed = capsys.readouterr().out
    assert rc != 0
    assert "inprocess" in printed
    assert "http" in printed


def test_end_to_end_real_service_native_dev_cases(tmp_path):
    from fastapi.testclient import TestClient

    from app.main import app
    from training.synthetic.evaluation.client import ServiceClient

    cases, problems = load_eval_cases(DATA_DIR, split="dev")
    assert not problems
    native_cases = []
    for case in cases:
        if case.resume_format != "native_pdf":
            continue
        native_docs = tuple(doc for doc in case.documents if doc.file_format == "native_pdf")
        if not native_docs:
            continue
        from dataclasses import replace

        native_cases.append(replace(case, documents=native_docs))
        if len(native_cases) == 3:
            break
    if not native_cases:
        pytest.skip("no dev cases with a native resume and native documents")
    with TestClient(app) as test_client:
        client = ServiceClient("http://testserver", transport=test_client)
        summary = run_cases(
            native_cases,
            client,
            tmp_path / "e2e",
            {
                "run_id": "e2e",
                "profile_source": "service",
                "splits": ["dev"],
                "dictionary_fingerprint": runner_module._dictionary_fingerprint(DATA_DIR),
                "service_commit": runner_module._git_commit(DATA_DIR),
                "service_url": "http://testserver",
                "started_at": "2026-12-16T00:00:00+00:00",
                "library_versions": {},
                "health": client.health(),
            },
            out=lambda message: None,
        )
    assert summary.applicants == len(native_cases)
    rows = _read_rows(tmp_path / "e2e" / "responses.jsonl")
    assert rows[0]["record"] == "header"
    assert len(rows) == 1 + len(native_cases)
    for row in rows[1:]:
        assert row["score"]["body"]["screening_status"]


def test_run_variants_flag_scores_only_variant_files(tmp_path, monkeypatch):
    data_dir = _cli_fixture(tmp_path)
    variants_dir = data_dir / "missing_variants"
    (variants_dir / "files").mkdir(parents=True)
    (variants_dir / "files" / "app_0001-m1.pdf").write_bytes(b"%PDF-variant")
    (variants_dir / "missing_variants.jsonl").write_text(
        json.dumps(
            {
                "variant_id": "app_0001-m1",
                "source_applicant_id": "app_0001",
                "split": "train",
                "kind": "missing_email",
                "expected_label": "MISSING",
                "expected_missing": ["email"],
                "layout": "single_column",
                "file_format": "native_pdf",
                "file_extension": "pdf",
                "quality_level": "clean",
            }
        )
        + "\n",
        encoding="utf-8",
    )
    fake = FakeClient()
    _patch_client(monkeypatch, fake)
    out_dir = tmp_path / "eval_runs"
    rc = cli.main(
        [
            "run",
            "--variants",
            "--data-dir",
            str(data_dir),
            "--out-dir",
            str(out_dir),
            "--run-id",
            "varrun",
        ]
    )
    assert rc == 0
    assert fake.calls == [("score", "app_0001")]
    rows = _read_rows(out_dir / "varrun" / "responses.jsonl")
    assert rows[0]["profile_source"] == "n/a"
    assert rows[1]["variant_id"] == "app_0001-m1"
    assert rows[1]["verifications"] == []
    assert rows[1]["reclassify"] is None


def test_progress_command_reports_done_remaining_failed_and_projection(tmp_path, monkeypatch, capsys):
    data_dir = _cli_fixture(tmp_path)
    _patch_client(monkeypatch, FakeClient())
    out_dir = tmp_path / "eval_runs"
    assert cli.main(["run", "--data-dir", str(data_dir), "--out-dir", str(out_dir), "--split", "train", "--run-id", "prog"]) == 0
    rc = cli.main(["progress", "--run-dir", str(out_dir / "prog"), "--split", "train", "--data-dir", str(data_dir)])
    printed = capsys.readouterr().out
    assert rc == 0
    assert "done=1" in printed
    assert "remaining=0" in printed
    assert "mean latency" in printed
    assert "projected" in printed


def test_limit_with_resume_processes_next_not_done(tmp_path, monkeypatch):
    data_dir = _cli_fixture(tmp_path)
    _patch_client(monkeypatch, FakeClient())
    out_dir = tmp_path / "eval_runs"
    base_args = ["run", "--data-dir", str(data_dir), "--out-dir", str(out_dir), "--run-id", "limrun"]
    assert cli.main(base_args + ["--limit", "1"]) == 0
    # Second run with same limit+resume: the only case is done, nothing new.
    assert cli.main(base_args + ["--limit", "1", "--resume"]) == 0
    rows = _read_rows(out_dir / "limrun" / "responses.jsonl")
    assert len(rows) == 2
    # Helper-level: next N not-done in id order.
    from training.synthetic.evaluation.runner import _next_unfinished

    class C:
        def __init__(self, applicant_id):
            self.applicant_id = applicant_id

    items = [C("app_0001"), C("app_0002"), C("app_0003")]
    assert [c.applicant_id for c in _next_unfinished(items, {"app_0001"}, 1, key=lambda c: c.applicant_id)] == ["app_0002"]


def test_stratified_sample_deterministic_and_at_least_one_per_stratum(tmp_path):
    from training.synthetic.evaluation.runner import stratified_sample
    from dataclasses import replace

    cases = [
        replace(_case(tmp_path, applicant_id=f"app_{i:04d}"), resume_layout="single_column" if i <= 4 else "timeline")
        for i in range(1, 7)
    ]
    ids1, strata1 = stratified_sample(cases, 4, 20261201)
    ids2, strata2 = stratified_sample(cases, 4, 20261201)
    assert ids1 == ids2 and strata1 == strata2
    assert len(ids1) == 4
    sampled_strata = {row["stratum"] for row in strata1 if row["sampled"] > 0}
    assert len(sampled_strata) == 2
    assert sum(row["sampled"] for row in strata1) == 4


def test_sample_command_prints_ids_and_strata(tmp_path, capsys):
    data_dir = _cli_fixture(tmp_path)
    rc = cli.main(["sample", "--data-dir", str(data_dir), "--split", "train", "--n", "1", "--seed", "20261201"])
    printed = capsys.readouterr().out
    assert rc == 0
    assert "app_0001" in printed
    assert "stratum" in printed.casefold()


def test_documents_only_requires_oracle_and_skips_score(tmp_path, monkeypatch):
    data_dir = _cli_fixture(tmp_path)
    fake = FakeClient()
    _patch_client(monkeypatch, fake)
    out_dir = tmp_path / "eval_runs"
    base_args = ["run", "--data-dir", str(data_dir), "--out-dir", str(out_dir), "--run-id", "docsonly"]
    assert cli.main(base_args + ["--documents-only"]) != 0
    assert fake.calls == []

    assert cli.main(base_args + ["--documents-only", "--oracle-profile"]) == 0
    assert fake.calls == [
        ("verify", "app_0001-coe-1"),
        ("verify", "app_0001-credential-2"),
    ]
    assert all(
        profile["personal_information"]["name"] == "Maria Dela Cruz"
        for profile in fake.verify_profiles
    )
    rows = _read_rows(out_dir / "docsonly" / "responses.jsonl")
    assert rows[0]["profile_source"] == "oracle"
    assert rows[0]["phases"] == "documents_only"
    assert rows[1]["score"] is None
    assert rows[1]["reclassify"] is None
    assert len(rows[1]["verifications"]) == 2
