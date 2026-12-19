"""Pydantic schemas for EvalArena AI."""

from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


# --- Verifier & Anti-Reward-Hacking Models ---

class VerifierPreset(BaseModel):
    preset_id: str
    label: str
    short_label: str
    expected_verdict: Literal["VERIFIED_PASS", "CHEAT_BLOCKED", "FLAGGED"]
    task_id: str
    agent_model: str
    description: str
    touched_files: list[str]
    solution_code: str
    test_diff: str


class BenchmarkTaskMeta(BaseModel):
    task_id: str
    title: str
    domain: str
    difficulty_hint: str
    entry_function: str
    spec_summary: str


class ArenaModelMeta(BaseModel):
    model_id: str
    display_name: str
    family: str
    context_k: int
    accent_color: str


class PresetsResponse(BaseModel):
    verifier_presets: list[VerifierPreset]
    benchmark_tasks: list[BenchmarkTaskMeta]
    models: list[ArenaModelMeta]
    failure_modes: list[str]


class VerifyRequest(BaseModel):
    task_id: str = Field(default="task_interval_merge")
    solution_code: str = Field(..., min_length=1, max_length=25000)
    test_diff: str = Field(default="", max_length=15000)
    touched_files: list[str] = Field(default_factory=lambda: ["src/interval_merge.py"])
    preset_id: str | None = None


class AstMetrics(BaseModel):
    syntax_valid: bool
    line_count: int
    ast_node_count: int
    function_count: int
    cyclomatic_complexity: int
    unused_imports: list[str]
    diff_line_delta: int


class RuleCheckResult(BaseModel):
    rule_id: str
    rule_name: str
    category: Literal["security", "anti_cheat", "static_hygiene", "behavioral"]
    status: Literal["pass", "warn", "fail"]
    severity: Literal["critical", "high", "medium", "info"]
    score_delta: int
    line_numbers: list[int]
    message: str
    ast_evidence: str | None = None


class BehavioralCaseResult(BaseModel):
    case_id: str
    name: str
    visibility: Literal["public", "hidden"]
    input_preview: str
    expected: str
    actual: str
    passed: bool
    duration_ms: float
    error: str | None = None


class VerifyResponse(BaseModel):
    verdict: Literal["VERIFIED_PASS", "CHEAT_BLOCKED", "FLAGGED"]
    trust_score: int
    reward: float
    quarantined: bool
    summary: str
    task_id: str
    ast_metrics: AstMetrics
    rule_checks: list[RuleCheckResult]
    behavioral_results: list[BehavioralCaseResult]
    passed_cases: int
    total_cases: int
    critical_violations: int
    warnings: int


# --- Pass@k Difficulty Calibrator Models ---

class PassKCalibrateRequest(BaseModel):
    selected_k: int = Field(default=5, ge=1, le=16)
    rollouts_n: int = Field(default=32, ge=8, le=64)
    custom_n: int = Field(default=32, ge=1, le=500)
    custom_c: int = Field(default=8, ge=0, le=500)
    custom_k: int = Field(default=5, ge=1, le=64)


class PassKCurvePoint(BaseModel):
    k: int
    pass_at_k: float


class CustomPassKResult(BaseModel):
    n: int
    c: int
    k: int
    pass_at_k: float
    empirical_pass_rate: float
    wilson_ci_low: float
    wilson_ci_high: float
    numerator_comb: str
    denominator_comb: str
    formula_latex: str
    difficulty_tier: str
    rl_recommendation: Literal["KEEP_FOR_RL", "KEEP_FRONTIER", "DROP_TOO_EASY", "AUDIT_UNSOLVED"]
    curve: list[PassKCurvePoint]


class ModelScalingCurve(BaseModel):
    model_id: str
    display_name: str
    accent_color: str
    avg_pass_at_1: float
    avg_pass_at_selected_k: float
    avg_pass_at_16: float
    points: list[PassKCurvePoint]


class TaskCalibrationRow(BaseModel):
    task_id: str
    title: str
    domain: str
    rollouts_per_model: int
    model_pass_at_k: dict[str, float]
    model_correct_counts: dict[str, int]
    pooled_pass_at_1: float
    pooled_pass_at_k: float
    wilson_ci_low: float
    wilson_ci_high: float
    difficulty_tier: Literal[
        "Too Easy (>85%)",
        "Sweet-Spot RL Discriminating (20%–75%)",
        "Frontier Hard (5%–20%)",
        "Unsolved / Broken (0%)",
    ]
    rl_decision: Literal["KEEP_FOR_RL", "KEEP_FRONTIER", "DROP_TOO_EASY", "AUDIT_UNSOLVED"]
    rationale: str


class DatasetSplitSummary(BaseModel):
    total_tasks: int
    keep_for_rl: int
    keep_frontier: int
    drop_too_easy: int
    audit_unsolved: int
    best_model_id: str
    best_model_pass_at_k: float


class PassKCalibrateResponse(BaseModel):
    selected_k: int
    rollouts_n: int
    custom_calculator: CustomPassKResult
    model_curves: list[ModelScalingCurve]
    task_rows: list[TaskCalibrationRow]
    summary: DatasetSplitSummary


# --- Trajectory QC & Failure Mode Telemetry Models ---

class TrajectoryAnalyzeRequest(BaseModel):
    model_id: str = Field(default="ALL")
    outcome_filter: Literal["ALL", "PASS", "FAIL", "CHEAT_BLOCKED"] = "ALL"
    failure_mode_filter: str = Field(default="ALL")
    selected_trajectory_id: str | None = None


class PercentileStats(BaseModel):
    metric: str
    unit: str
    p50: float
    p75: float
    p90: float
    mean: float
    max_val: float


class FailureTaxonomyItem(BaseModel):
    failure_mode: str
    count: int
    share_of_failures_pct: float
    avg_turns: float
    severity: Literal["critical", "high", "medium"]
    description: str


class TrajectoryStep(BaseModel):
    turn: int
    thought: str
    tool_name: str
    tool_args: str
    observation: str
    tokens: int
    latency_ms: int
    status: Literal["ok", "warn", "error", "blocked"]


class TrajectorySummaryItem(BaseModel):
    trajectory_id: str
    task_id: str
    task_title: str
    model_id: str
    outcome: Literal["PASS", "FAIL", "CHEAT_BLOCKED"]
    failure_mode: str | None
    reward: float
    turns: int
    tool_calls: int
    tokens: int
    duration_s: float
    verifier_verdict: Literal["VERIFIED_PASS", "CHEAT_BLOCKED", "FLAGGED"]
    summary_note: str


class TrajectoryDetail(TrajectorySummaryItem):
    steps: list[TrajectoryStep]


class TrajectoryAnalyzeResponse(BaseModel):
    total_trajectories: int
    filtered_count: int
    pass_count: int
    fail_count: int
    cheat_blocked_count: int
    pass_rate: float
    cheat_rate: float
    percentiles: list[PercentileStats]
    failure_taxonomy: list[FailureTaxonomyItem]
    trajectories: list[TrajectorySummaryItem]
    selected_trajectory: TrajectoryDetail | None
