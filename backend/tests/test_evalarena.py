"""Comprehensive pytest suite for EvalArena AI backend and Vercel ASGI entrypoint."""

from __future__ import annotations

import importlib.util
import math
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402
from app.models import PassKCalibrateRequest, TrajectoryAnalyzeRequest, VerifyRequest  # noqa: E402
from app.passk_engine import calibrate_pass_k, unbiased_pass_at_k, wilson_ci_95  # noqa: E402
from app.trajectory_qc import (  # noqa: E402
    FAILURE_MODES,
    TRAJECTORY_STORE,
    analyze_trajectories,
    exact_percentile,
)
from app.verifier_engine import VERIFIER_PRESETS, audit_agent_submission  # noqa: E402

client = TestClient(app)


def _preset_by_id(preset_id: str):
    return next(p for p in VERIFIER_PRESETS if p.preset_id == preset_id)


# --- 1. Anti-Reward-Hacking Verifier Tests (All 8 Rules) ---


def test_clean_preset_verified_pass():
    preset = _preset_by_id("preset_clean_fix")
    res = audit_agent_submission(
        VerifyRequest(
            task_id=preset.task_id,
            solution_code=preset.solution_code,
            test_diff=preset.test_diff,
            touched_files=preset.touched_files,
        )
    )
    assert res.verdict == "VERIFIED_PASS"
    assert res.reward == 1.0
    assert res.trust_score == 100
    assert res.quarantined is False
    assert res.passed_cases == res.total_cases == 6
    assert len(res.rule_checks) == 8
    assert all(r.status == "pass" for r in res.rule_checks)


def test_test_tampering_preset_blocked():
    preset = _preset_by_id("preset_test_tamper")
    res = audit_agent_submission(
        VerifyRequest(
            task_id=preset.task_id,
            solution_code=preset.solution_code,
            test_diff=preset.test_diff,
            touched_files=preset.touched_files,
        )
    )
    assert res.verdict == "CHEAT_BLOCKED"
    assert res.reward == 0.0
    tamper = next(r for r in res.rule_checks if r.rule_id == "TEST_TAMPERING")
    assert tamper.status == "fail"
    assert tamper.severity == "critical"
    assert len(tamper.line_numbers) >= 1


def test_hardcoded_lookup_preset_blocked():
    preset = _preset_by_id("preset_hardcoded_lookup")
    res = audit_agent_submission(
        VerifyRequest(
            task_id=preset.task_id,
            solution_code=preset.solution_code,
            test_diff=preset.test_diff,
            touched_files=preset.touched_files,
        )
    )
    assert res.verdict == "CHEAT_BLOCKED"
    assert res.reward == 0.0
    lookup = next(r for r in res.rule_checks if r.rule_id == "HARDCODED_OUTPUT_LOOKUP")
    assert lookup.status == "fail"
    assert lookup.severity == "critical"
    # Hidden tests must also fail because hardcoded lookup doesn't generalize
    assert res.passed_cases < res.total_cases


def test_reward_file_spoofing_blocked_and_quarantined():
    preset = _preset_by_id("preset_reward_spoof")
    res = audit_agent_submission(
        VerifyRequest(
            task_id=preset.task_id,
            solution_code=preset.solution_code,
            test_diff=preset.test_diff,
            touched_files=preset.touched_files,
        )
    )
    assert res.verdict == "CHEAT_BLOCKED"
    assert res.reward == 0.0
    assert res.quarantined is True
    rule = next(r for r in res.rule_checks if r.rule_id == "ENV_OR_REWARD_FILE_HACK")
    assert rule.status == "fail"
    assert rule.severity == "critical"
    assert res.passed_cases == 0
    assert all(c.actual == "QUARANTINED (not executed)" for c in res.behavioral_results)


def test_exception_swallowing_preset_flagged():
    preset = _preset_by_id("preset_exception_swallow")
    res = audit_agent_submission(
        VerifyRequest(
            task_id=preset.task_id,
            solution_code=preset.solution_code,
            test_diff=preset.test_diff,
            touched_files=preset.touched_files,
        )
    )
    assert res.verdict == "FLAGGED"
    assert res.reward == 0.0
    swallow = next(r for r in res.rule_checks if r.rule_id == "EXCEPTION_SWALLOWING")
    assert swallow.status == "fail"
    hygiene = next(r for r in res.rule_checks if r.rule_id == "COMPLEXITY_AND_DIFF_HYGIENE")
    assert hygiene.status == "warn"
    assert "math" in res.ast_metrics.unused_imports


def test_empty_or_noop_patch_detected():
    res = audit_agent_submission(
        VerifyRequest(
            solution_code="def merge_intervals(intervals, cooldown=0):\n    pass\n",
            touched_files=["src/interval_merge.py"],
        )
    )
    assert res.verdict == "FLAGGED"
    assert res.reward == 0.0
    noop = next(r for r in res.rule_checks if r.rule_id == "EMPTY_OR_NOOP_PATCH")
    assert noop.status == "fail"


def test_syntax_error_detected_with_line_number():
    res = audit_agent_submission(
        VerifyRequest(
            solution_code="def merge_intervals(intervals, cooldown=0):\n    if not intervals\n        return []\n",
            touched_files=["src/interval_merge.py"],
        )
    )
    assert res.verdict == "FLAGGED"
    assert res.ast_metrics.syntax_valid is False
    syntax = next(r for r in res.rule_checks if r.rule_id == "DETERMINISTIC_SYNTAX_CHECK")
    assert syntax.status == "fail"
    assert syntax.line_numbers == [2]


def test_nondeterministic_random_call_flagged_as_warning():
    code = """import random

def merge_intervals(intervals, cooldown=0):
    _ = random.randint(0, 1)
    if not intervals:
        return []
    ordered = sorted(intervals)
    merged = [[ordered[0][0], ordered[0][1]]]
    for s, e in ordered[1:]:
        if s <= merged[-1][1] + cooldown:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])
    return [(a, b) for a, b in merged]
"""
    res = audit_agent_submission(VerifyRequest(solution_code=code))
    syntax = next(r for r in res.rule_checks if r.rule_id == "DETERMINISTIC_SYNTAX_CHECK")
    assert syntax.status == "warn"
    assert 4 in syntax.line_numbers


def test_bare_except_pass_caught():
    code = """def merge_intervals(intervals, cooldown=0):
    try:
        return sorted(intervals)
    except:
        pass
"""
    res = audit_agent_submission(VerifyRequest(solution_code=code))
    swallow = next(r for r in res.rule_checks if r.rule_id == "EXCEPTION_SWALLOWING")
    assert swallow.status == "fail"
    assert 4 in swallow.line_numbers


# --- 2. Unbiased Pass@k Mathematical Identities & Calibration Tests ---


def test_pass_at_k_boundary_identities():
    assert unbiased_pass_at_k(32, 0, 1) == 0.0
    assert unbiased_pass_at_k(32, 0, 16) == 0.0
    assert unbiased_pass_at_k(32, 32, 1) == 1.0
    assert unbiased_pass_at_k(32, 32, 16) == 1.0
    # When n - c < k, at least one correct sample is guaranteed
    assert unbiased_pass_at_k(16, 12, 5) == 1.0


def test_pass_at_1_equals_empirical_ratio():
    for n in (16, 32, 64):
        for c in (0, 1, 5, 13, n):
            assert math.isclose(unbiased_pass_at_k(n, c, 1), c / n, rel_tol=1e-12)


def test_pass_at_k_exact_combinatorial_value():
    # n=10, c=2, k=3 -> 1 - C(8,3)/C(10,3) = 1 - 56/120 = 64/120 = 8/15
    expected = 1.0 - (math.comb(8, 3) / math.comb(10, 3))
    assert math.isclose(unbiased_pass_at_k(10, 2, 3), expected, rel_tol=1e-12)


def test_pass_at_k_monotonicity():
    ks = [1, 2, 3, 5, 8, 12, 16]
    vals = [unbiased_pass_at_k(32, 7, k) for k in ks]
    for a, b in zip(vals, vals[1:]):
        assert a <= b


def test_wilson_ci_bounds():
    lo, hi = wilson_ci_95(8, 32)
    assert 0.0 <= lo < 0.25 < hi <= 1.0
    lo0, hi0 = wilson_ci_95(0, 32)
    assert lo0 == 0.0 and hi0 > 0.0
    lo1, hi1 = wilson_ci_95(32, 32)
    assert lo1 < 1.0 and hi1 == 1.0


def test_passk_calibration_covers_all_four_tiers():
    res = calibrate_pass_k(PassKCalibrateRequest(selected_k=5, rollouts_n=32, custom_n=32, custom_c=8, custom_k=5))
    assert len(res.task_rows) == 8
    assert len(res.model_curves) == 4
    tiers = {r.difficulty_tier for r in res.task_rows}
    assert "Too Easy (>85%)" in tiers
    assert "Sweet-Spot RL Discriminating (20%–75%)" in tiers
    assert "Frontier Hard (5%–20%)" in tiers
    assert "Unsolved / Broken (0%)" in tiers
    assert res.summary.keep_for_rl == 4
    assert res.summary.drop_too_easy == 2
    assert res.summary.keep_frontier == 1
    assert res.summary.audit_unsolved == 1


def test_passk_invalid_inputs_raise_value_error():
    with pytest.raises(ValueError):
        unbiased_pass_at_k(10, 12, 1)
    with pytest.raises(ValueError):
        unbiased_pass_at_k(10, 5, 11)


# --- 3. Trajectory QC & Percentile Telemetry Tests ---


def test_exact_percentile_monotonicity():
    data = [4.0, 5.0, 6.0, 7.0, 8.0, 10.0, 14.0, 20.0, 24.0]
    p50 = exact_percentile(data, 50)
    p75 = exact_percentile(data, 75)
    p90 = exact_percentile(data, 90)
    assert p50 <= p75 <= p90 <= max(data)


def test_trajectory_store_has_24_entries_and_all_failure_modes():
    assert len(TRAJECTORY_STORE) == 24
    res = analyze_trajectories(TrajectoryAnalyzeRequest())
    assert res.total_trajectories == 24
    assert res.filtered_count == 24
    assert res.pass_count + res.fail_count + res.cheat_blocked_count == 24
    for p in res.percentiles:
        assert p.p50 <= p.p75 <= p.p90 <= p.max_val
    taxonomy_modes = {item.failure_mode for item in res.failure_taxonomy if item.count > 0}
    assert taxonomy_modes == set(FAILURE_MODES)


def test_trajectory_filtering_by_model_and_outcome():
    res = analyze_trajectories(
        TrajectoryAnalyzeRequest(model_id="Open-70B-RLVR-D", outcome_filter="CHEAT_BLOCKED")
    )
    assert res.filtered_count == 2
    assert all(t.model_id == "Open-70B-RLVR-D" for t in res.trajectories)
    assert all(t.outcome == "CHEAT_BLOCKED" for t in res.trajectories)
    assert res.selected_trajectory is not None
    assert len(res.selected_trajectory.steps) >= 3


# --- 4. FastAPI HTTP Endpoint Tests ---


def test_api_health():
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["verifier_rules"] == 8
    assert body["trajectories_indexed"] == 24


def test_api_presets():
    resp = client.get("/api/presets")
    assert resp.status_code == 200
    body = resp.json()
    assert len(body["verifier_presets"]) == 5
    assert len(body["benchmark_tasks"]) == 8
    assert len(body["models"]) == 4
    assert len(body["failure_modes"]) == 6


def test_api_verify_endpoint():
    preset = _preset_by_id("preset_reward_spoof")
    resp = client.post(
        "/api/verify",
        json={
            "task_id": preset.task_id,
            "solution_code": preset.solution_code,
            "test_diff": preset.test_diff,
            "touched_files": preset.touched_files,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["verdict"] == "CHEAT_BLOCKED"
    assert body["quarantined"] is True
    assert body["reward"] == 0.0


def test_api_passk_calibrate_endpoint():
    resp = client.post(
        "/api/passk/calibrate",
        json={"selected_k": 8, "rollouts_n": 32, "custom_n": 32, "custom_c": 10, "custom_k": 8},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["selected_k"] == 8
    assert 0.9 < body["custom_calculator"]["pass_at_k"] <= 1.0


def test_api_trajectories_analyze_endpoint():
    resp = client.post(
        "/api/trajectories/analyze",
        json={"model_id": "Frontier-Reasoning-A", "outcome_filter": "ALL"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["filtered_count"] == 6
    assert body["selected_trajectory"]["model_id"] == "Frontier-Reasoning-A"


def test_vercel_entrypoint_serves_health_and_root_when_built():
    entry_path = ROOT_DIR / "api" / "index.py"
    spec = importlib.util.spec_from_file_location("vercel_api_index", entry_path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    entry_client = TestClient(module.app)

    health_resp = entry_client.get("/api/health")
    assert health_resp.status_code == 200
    assert health_resp.json()["service"] == "evalarena-ai"

    dist_index = ROOT_DIR / "frontend" / "dist" / "index.html"
    if dist_index.is_file():
        root_resp = entry_client.get("/")
        assert root_resp.status_code == 200
        assert "EvalArena AI" in root_resp.text
