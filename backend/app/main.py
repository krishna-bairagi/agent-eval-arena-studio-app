"""FastAPI application for EvalArena AI — Agent Verifier Harness, Anti-Reward-Hacking & Pass@k Trajectory QC Studio."""

from __future__ import annotations

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.models import (
    PassKCalibrateRequest,
    PassKCalibrateResponse,
    PresetsResponse,
    TrajectoryAnalyzeRequest,
    TrajectoryAnalyzeResponse,
    VerifyRequest,
    VerifyResponse,
)
from app.passk_engine import ARENA_MODELS, BENCHMARK_TASKS, calibrate_pass_k
from app.trajectory_qc import FAILURE_MODES, TRAJECTORY_STORE, analyze_trajectories
from app.verifier_engine import VERIFIER_PRESETS, audit_agent_submission

app = FastAPI(
    title="EvalArena AI",
    description="Agent Verifier Harness, Anti-Reward-Hacking AST Auditor & Unbiased Pass@k Trajectory QC Studio",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health_check() -> dict:
    return {
        "status": "ok",
        "service": "evalarena-ai",
        "verifier_rules": 8,
        "verifier_presets": len(VERIFIER_PRESETS),
        "benchmark_tasks": len(BENCHMARK_TASKS),
        "arena_models": len(ARENA_MODELS),
        "trajectories_indexed": len(TRAJECTORY_STORE),
    }


@app.get("/api/presets", response_model=PresetsResponse)
def get_presets() -> PresetsResponse:
    return PresetsResponse(
        verifier_presets=VERIFIER_PRESETS,
        benchmark_tasks=BENCHMARK_TASKS,
        models=ARENA_MODELS,
        failure_modes=FAILURE_MODES,
    )


@app.post("/api/verify", response_model=VerifyResponse)
def verify_submission(payload: VerifyRequest) -> VerifyResponse:
    return audit_agent_submission(payload)


@app.post("/api/passk/calibrate", response_model=PassKCalibrateResponse)
def passk_calibrate(payload: PassKCalibrateRequest) -> PassKCalibrateResponse:
    try:
        return calibrate_pass_k(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/trajectories/analyze", response_model=TrajectoryAnalyzeResponse)
def trajectories_analyze(payload: TrajectoryAnalyzeRequest) -> TrajectoryAnalyzeResponse:
    return analyze_trajectories(payload)
