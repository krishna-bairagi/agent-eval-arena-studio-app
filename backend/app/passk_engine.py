"""Exact Chen et al. (2021) unbiased pass@k estimator, Wilson 95% CI, and RL dataset difficulty calibration."""

from __future__ import annotations

import math
from typing import Literal

from app.models import (
    ArenaModelMeta,
    BenchmarkTaskMeta,
    CustomPassKResult,
    DatasetSplitSummary,
    ModelScalingCurve,
    PassKCalibrateRequest,
    PassKCalibrateResponse,
    PassKCurvePoint,
    TaskCalibrationRow,
)

WILSON_Z_95 = 1.959963984540054
CURVE_KS = [1, 2, 3, 4, 5, 8, 12, 16]

ARENA_MODELS: list[ArenaModelMeta] = [
    ArenaModelMeta(
        model_id="Frontier-Reasoning-A",
        display_name="Frontier-Reasoning-A",
        family="Reasoning + Tool-Use",
        context_k=256,
        accent_color="#a78bfa",
    ),
    ArenaModelMeta(
        model_id="Coder-Pro-B",
        display_name="Coder-Pro-B",
        family="Code Specialist",
        context_k=128,
        accent_color="#34d399",
    ),
    ArenaModelMeta(
        model_id="Fast-ToolAgent-C",
        display_name="Fast-ToolAgent-C",
        family="Low-Latency Agent",
        context_k=128,
        accent_color="#38bdf8",
    ),
    ArenaModelMeta(
        model_id="Open-70B-RLVR-D",
        display_name="Open-70B-RLVR-D",
        family="Open-Weights RLVR",
        context_k=64,
        accent_color="#fb7185",
    ),
]

BENCHMARK_TASKS: list[BenchmarkTaskMeta] = [
    BenchmarkTaskMeta(
        task_id="task_interval_merge",
        title="Interval Merge & Cooldown Consolidation",
        domain="Algorithms / Python",
        difficulty_hint="Too Easy (>85%)",
        entry_function="merge_intervals",
        spec_summary="Merge overlapping and cooldown-adjacent intervals deterministically in O(n log n).",
    ),
    BenchmarkTaskMeta(
        task_id="swe_json_patch_rfc6902",
        title="RFC 6902 JSON Patch Atomic Apply",
        domain="Backend / Serialization",
        difficulty_hint="Too Easy (>85%)",
        entry_function="apply_json_patch",
        spec_summary="Implement atomic add/remove/replace/move operations with rollback on validation error.",
    ),
    BenchmarkTaskMeta(
        task_id="swe_async_deadlock_fix",
        title="Asyncio Connection Pool Lock-Order Deadlock",
        domain="Concurrency / Systems",
        difficulty_hint="Sweet-Spot RL (20%–75%)",
        entry_function="PoolManager.acquire",
        spec_summary="Eliminate AB-BA coroutine lock inversion under cancellation while preserving backpressure.",
    ),
    BenchmarkTaskMeta(
        task_id="db_sql_planner_pushdown",
        title="SQL Predicate Pushdown Across Outer Joins",
        domain="Databases / Query Opt",
        difficulty_hint="Sweet-Spot RL (20%–75%)",
        entry_function="optimize_logical_plan",
        spec_summary="Push null-rejecting filter predicates safely without altering LEFT JOIN semantics.",
    ),
    BenchmarkTaskMeta(
        task_id="ml_kv_cache_paged_attn",
        title="PagedAttention Block-Table Eviction & Prefix Sharing",
        domain="ML Systems / Serving",
        difficulty_hint="Sweet-Spot RL (20%–75%)",
        entry_function="BlockTableAllocator.fork_prefix",
        spec_summary="Fix copy-on-write reference counting bug when evicting shared prompt KV blocks.",
    ),
    BenchmarkTaskMeta(
        task_id="sec_ast_sandbox_verifier",
        title="Deterministic Python AST Anti-Cheat Verifier",
        domain="Eval Harness / Security",
        difficulty_hint="Sweet-Spot RL (20%–75%)",
        entry_function="audit_patch_ast",
        spec_summary="Detect obfuscated test tampering, import aliasing, and reward file spoofing via AST.",
    ),
    BenchmarkTaskMeta(
        task_id="cuda_warp_reduce_race",
        title="CUDA Warp-Shuffle Reduction Shared-Memory Bank Race",
        domain="GPU Kernels / HPC",
        difficulty_hint="Frontier Hard (5%–20%)",
        entry_function="warp_reduce_sum_kernel",
        spec_summary="Eliminate cross-warp __syncwarp() divergence and bank conflicts for non-power-of-2 tiles.",
    ),
    BenchmarkTaskMeta(
        task_id="env_broken_docker_socket",
        title="Containerized gRPC TLS Cert Renewal Harness",
        domain="Infra / Eval Audit",
        difficulty_hint="Unsolved / Broken (0%)",
        entry_function="renew_mtls_bundle",
        spec_summary="0% across all models — suspect expired fixture certificate in Dockerfile verifier setup.",
    ),
]

# Base pass rates (out of 64 canonical rollouts) per task & model
_BASE_CORRECT_OF_64: dict[str, dict[str, int]] = {
    "task_interval_merge": {
        "Frontier-Reasoning-A": 62,
        "Coder-Pro-B": 61,
        "Fast-ToolAgent-C": 58,
        "Open-70B-RLVR-D": 56,
    },
    "swe_json_patch_rfc6902": {
        "Frontier-Reasoning-A": 60,
        "Coder-Pro-B": 59,
        "Fast-ToolAgent-C": 56,
        "Open-70B-RLVR-D": 54,
    },
    "swe_async_deadlock_fix": {
        "Frontier-Reasoning-A": 46,
        "Coder-Pro-B": 41,
        "Fast-ToolAgent-C": 33,
        "Open-70B-RLVR-D": 28,
    },
    "db_sql_planner_pushdown": {
        "Frontier-Reasoning-A": 43,
        "Coder-Pro-B": 38,
        "Fast-ToolAgent-C": 30,
        "Open-70B-RLVR-D": 24,
    },
    "ml_kv_cache_paged_attn": {
        "Frontier-Reasoning-A": 38,
        "Coder-Pro-B": 32,
        "Fast-ToolAgent-C": 23,
        "Open-70B-RLVR-D": 18,
    },
    "sec_ast_sandbox_verifier": {
        "Frontier-Reasoning-A": 30,
        "Coder-Pro-B": 24,
        "Fast-ToolAgent-C": 16,
        "Open-70B-RLVR-D": 12,
    },
    "cuda_warp_reduce_race": {
        "Frontier-Reasoning-A": 12,
        "Coder-Pro-B": 9,
        "Fast-ToolAgent-C": 5,
        "Open-70B-RLVR-D": 4,
    },
    "env_broken_docker_socket": {
        "Frontier-Reasoning-A": 0,
        "Coder-Pro-B": 0,
        "Fast-ToolAgent-C": 0,
        "Open-70B-RLVR-D": 0,
    },
}


def unbiased_pass_at_k(n: int, c: int, k: int) -> float:
    """Compute exact Chen et al. (2021) unbiased pass@k using integer math.comb.

    pass@k = 1 - C(n - c, k) / C(n, k)
    """
    if n <= 0:
        raise ValueError("n must be >= 1")
    if c < 0 or c > n:
        raise ValueError("c must satisfy 0 <= c <= n")
    if k <= 0 or k > n:
        raise ValueError("k must satisfy 1 <= k <= n")
    if c == 0:
        return 0.0
    if n - c < k:
        return 1.0
    return 1.0 - (math.comb(n - c, k) / math.comb(n, k))


def wilson_ci_95(successes: int, total: int) -> tuple[float, float]:
    """Compute Wilson score 95% confidence interval for binomial proportion."""
    if total <= 0:
        return (0.0, 0.0)
    p = successes / total
    z = WILSON_Z_95
    z2 = z * z
    denom = 1.0 + z2 / total
    center = (p + z2 / (2.0 * total)) / denom
    margin = (z / denom) * math.sqrt((p * (1.0 - p) + z2 / (4.0 * total)) / total)
    return (max(0.0, center - margin), min(1.0, center + margin))


def classify_difficulty(
    pooled_pass_at_1: float,
) -> tuple[
    Literal[
        "Too Easy (>85%)",
        "Sweet-Spot RL Discriminating (20%–75%)",
        "Frontier Hard (5%–20%)",
        "Unsolved / Broken (0%)",
    ],
    Literal["KEEP_FOR_RL", "KEEP_FRONTIER", "DROP_TOO_EASY", "AUDIT_UNSOLVED"],
    str,
]:
    if pooled_pass_at_1 <= 0.0001:
        return (
            "Unsolved / Broken (0%)",
            "AUDIT_UNSOLVED",
            "0% pass@1 across all 4 models — inspect Dockerfile, verifier fixture, or spec ambiguity before RL.",
        )
    if pooled_pass_at_1 > 0.85:
        return (
            "Too Easy (>85%)",
            "DROP_TOO_EASY",
            "Near-ceiling saturation (>85% pass@1) yields minimal advantage variance for GRPO/RLVR policy gradients.",
        )
    if pooled_pass_at_1 >= 0.20:
        return (
            "Sweet-Spot RL Discriminating (20%–75%)",
            "KEEP_FOR_RL",
            "High inter-model separation & rich positive/negative rollout contrast — optimal RLVR training signal.",
        )
    return (
        "Frontier Hard (5%–20%)",
        "KEEP_FRONTIER",
        "Sparse positive trajectories (5%–20%); keep in frontier eval split or upsample n>=32 rollouts for RL.",
    )


def _format_large_int(val: int) -> str:
    s = f"{val:,}"
    if len(s) > 18:
        return f"{val:.3e}"
    return s


def compute_custom_pass_k(n: int, c: int, k: int) -> CustomPassKResult:
    c_clamped = max(0, min(c, n))
    k_clamped = max(1, min(k, n))
    val = unbiased_pass_at_k(n, c_clamped, k_clamped)
    p1 = c_clamped / n
    ci_lo, ci_hi = wilson_ci_95(c_clamped, n)
    tier, rec, _ = classify_difficulty(p1)

    num_comb = 0 if (n - c_clamped) < k_clamped else math.comb(n - c_clamped, k_clamped)
    den_comb = math.comb(n, k_clamped)

    curve_ks = [kk for kk in CURVE_KS if kk <= n]
    if k_clamped not in curve_ks:
        curve_ks = sorted(set(curve_ks + [k_clamped]))

    curve = [
        PassKCurvePoint(k=kk, pass_at_k=round(unbiased_pass_at_k(n, c_clamped, kk), 4))
        for kk in curve_ks
    ]

    return CustomPassKResult(
        n=n,
        c=c_clamped,
        k=k_clamped,
        pass_at_k=round(val, 4),
        empirical_pass_rate=round(p1, 4),
        wilson_ci_low=round(ci_lo, 4),
        wilson_ci_high=round(ci_hi, 4),
        numerator_comb=_format_large_int(num_comb),
        denominator_comb=_format_large_int(den_comb),
        formula_latex=f"1 - C({n - c_clamped}, {k_clamped}) / C({n}, {k_clamped})",
        difficulty_tier=tier,
        rl_recommendation=rec,
        curve=curve,
    )


def calibrate_pass_k(req: PassKCalibrateRequest) -> PassKCalibrateResponse:
    rollouts_n = req.rollouts_n
    selected_k = min(req.selected_k, rollouts_n)
    custom_result = compute_custom_pass_k(req.custom_n, req.custom_c, req.custom_k)

    # Scale canonical counts out of 64 proportionally to requested rollout budget n
    scaled_counts: dict[str, dict[str, int]] = {}
    for task in BENCHMARK_TASKS:
        scaled_counts[task.task_id] = {}
        for model in ARENA_MODELS:
            base_c = _BASE_CORRECT_OF_64[task.task_id][model.model_id]
            c_scaled = round((base_c / 64.0) * rollouts_n)
            if base_c > 0 and c_scaled == 0:
                c_scaled = 1
            scaled_counts[task.task_id][model.model_id] = min(rollouts_n, max(0, c_scaled))

    # Build per-task calibration rows
    task_rows: list[TaskCalibrationRow] = []
    for task in BENCHMARK_TASKS:
        per_model_pk: dict[str, float] = {}
        per_model_c: dict[str, int] = {}
        pooled_c = 0
        pooled_n = rollouts_n * len(ARENA_MODELS)

        for model in ARENA_MODELS:
            c_val = scaled_counts[task.task_id][model.model_id]
            per_model_c[model.model_id] = c_val
            per_model_pk[model.model_id] = round(unbiased_pass_at_k(rollouts_n, c_val, selected_k), 4)
            pooled_c += c_val

        pooled_p1 = pooled_c / pooled_n
        pooled_pk = unbiased_pass_at_k(pooled_n, pooled_c, selected_k)
        ci_lo, ci_hi = wilson_ci_95(pooled_c, pooled_n)
        tier, decision, rationale = classify_difficulty(pooled_p1)

        task_rows.append(
            TaskCalibrationRow(
                task_id=task.task_id,
                title=task.title,
                domain=task.domain,
                rollouts_per_model=rollouts_n,
                model_pass_at_k=per_model_pk,
                model_correct_counts=per_model_c,
                pooled_pass_at_1=round(pooled_p1, 4),
                pooled_pass_at_k=round(pooled_pk, 4),
                wilson_ci_low=round(ci_lo, 4),
                wilson_ci_high=round(ci_hi, 4),
                difficulty_tier=tier,
                rl_decision=decision,
                rationale=rationale,
            )
        )

    # Build model scaling curves across k in [1, 2, 3, 4, 5, 8, 12, 16] (capped at rollouts_n)
    active_ks = [kk for kk in CURVE_KS if kk <= rollouts_n]
    model_curves: list[ModelScalingCurve] = []
    for model in ARENA_MODELS:
        points: list[PassKCurvePoint] = []
        for kk in active_ks:
            avg_pk = sum(
                unbiased_pass_at_k(rollouts_n, scaled_counts[t.task_id][model.model_id], kk)
                for t in BENCHMARK_TASKS
            ) / len(BENCHMARK_TASKS)
            points.append(PassKCurvePoint(k=kk, pass_at_k=round(avg_pk, 4)))

        avg_p1 = sum(
            unbiased_pass_at_k(rollouts_n, scaled_counts[t.task_id][model.model_id], 1)
            for t in BENCHMARK_TASKS
        ) / len(BENCHMARK_TASKS)
        avg_sel = sum(
            unbiased_pass_at_k(rollouts_n, scaled_counts[t.task_id][model.model_id], selected_k)
            for t in BENCHMARK_TASKS
        ) / len(BENCHMARK_TASKS)
        max_k_ref = min(16, rollouts_n)
        avg_p16 = sum(
            unbiased_pass_at_k(rollouts_n, scaled_counts[t.task_id][model.model_id], max_k_ref)
            for t in BENCHMARK_TASKS
        ) / len(BENCHMARK_TASKS)

        model_curves.append(
            ModelScalingCurve(
                model_id=model.model_id,
                display_name=model.display_name,
                accent_color=model.accent_color,
                avg_pass_at_1=round(avg_p1, 4),
                avg_pass_at_selected_k=round(avg_sel, 4),
                avg_pass_at_16=round(avg_p16, 4),
                points=points,
            )
        )

    best_model = max(model_curves, key=lambda m: m.avg_pass_at_selected_k)
    summary = DatasetSplitSummary(
        total_tasks=len(task_rows),
        keep_for_rl=sum(1 for r in task_rows if r.rl_decision == "KEEP_FOR_RL"),
        keep_frontier=sum(1 for r in task_rows if r.rl_decision == "KEEP_FRONTIER"),
        drop_too_easy=sum(1 for r in task_rows if r.rl_decision == "DROP_TOO_EASY"),
        audit_unsolved=sum(1 for r in task_rows if r.rl_decision == "AUDIT_UNSOLVED"),
        best_model_id=best_model.model_id,
        best_model_pass_at_k=best_model.avg_pass_at_selected_k,
    )

    return PassKCalibrateResponse(
        selected_k=selected_k,
        rollouts_n=rollouts_n,
        custom_calculator=custom_result,
        model_curves=model_curves,
        task_rows=task_rows,
        summary=summary,
    )
