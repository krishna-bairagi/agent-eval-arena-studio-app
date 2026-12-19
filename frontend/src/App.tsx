import React, { useEffect, useState } from "react";
import { Activity, BarChart3, ShieldCheck } from "lucide-react";
import { fetchHealth, fetchPresets } from "./api";
import { PassKCalibrator } from "./components/PassKCalibrator";
import { TrajectoryQC } from "./components/TrajectoryQC";
import { VerifierLab } from "./components/VerifierLab";
import type { HealthResponse, PresetsResponse } from "./types";

type TabId = "verifier" | "passk" | "trajectories";

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>("verifier");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [presetsData, setPresetsData] = useState<PresetsResponse | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    Promise.all([fetchHealth(), fetchPresets()])
      .then(([h, p]) => {
        if (!mounted) return;
        setHealth(h);
        setPresetsData(p);
      })
      .catch((err) => {
        if (!mounted) return;
        setBootError(err instanceof Error ? err.message : "Failed to initialize EvalArena API");
      });
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="app-shell">
      {/* Topbar */}
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand-mark" aria-hidden="true">
            <ShieldCheck size={22} />
          </div>
          <div className="brand-copy">
            <h1 className="brand-title">
              EvalArena AI <span className="brand-tag mono">RLVR HARNESS</span>
            </h1>
            <p className="brand-subtitle">
              Agent Verifier Harness, Anti-Reward-Hacking AST Auditor &amp; Unbiased Pass@k
              Trajectory QC Studio
            </p>
          </div>
        </div>

        <div className="topbar-badges">
          <span className="status-pill status-emerald mono">
            <span className="live-dot" />
            {health ? `${health.verifier_rules} AST/Behavioral Rules` : "Connecting..."}
          </span>
          <span className="status-pill status-violet mono">
            {health ? `${health.benchmark_tasks} Tasks · ${health.arena_models} Models` : "Loading..."}
          </span>
          <span className="status-pill status-rose mono">
            {health ? `${health.trajectories_indexed} Trajectories` : "Telemetry"}
          </span>
        </div>
      </header>

      {/* Primary 3-Tab Navigation */}
      <nav className="tab-nav" aria-label="EvalArena studio views">
        <button
          type="button"
          data-tab="verifier"
          className={`tab-btn ${activeTab === "verifier" ? "active" : ""}`}
          onClick={() => setActiveTab("verifier")}
        >
          <ShieldCheck size={16} />
          <span>1. Anti-Reward-Hacking Verifier Lab</span>
        </button>
        <button
          type="button"
          data-tab="passk"
          className={`tab-btn ${activeTab === "passk" ? "active" : ""}`}
          onClick={() => setActiveTab("passk")}
        >
          <BarChart3 size={16} />
          <span>2. Pass@k Difficulty Calibrator &amp; RL Filter</span>
        </button>
        <button
          type="button"
          data-tab="trajectories"
          className={`tab-btn ${activeTab === "trajectories" ? "active" : ""}`}
          onClick={() => setActiveTab("trajectories")}
        >
          <Activity size={16} />
          <span>3. Trajectory QC &amp; Failure Taxonomy</span>
        </button>
      </nav>

      {/* Main Content */}
      <main className="main-content">
        {bootError ? (
          <div className="panel error-panel">
            <div className="error-banner">{bootError}</div>
          </div>
        ) : !presetsData ? (
          <div className="panel empty-state">Bootstrapping EvalArena AI verifier harness...</div>
        ) : (
          <>
            {activeTab === "verifier" && <VerifierLab presets={presetsData.verifier_presets} />}
            {activeTab === "passk" && <PassKCalibrator models={presetsData.models} />}
            {activeTab === "trajectories" && <TrajectoryQC models={presetsData.models} />}
          </>
        )}
      </main>
    </div>
  );
}
