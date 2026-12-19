import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertOctagon,
  CheckCircle2,
  Clock,
  Cpu,
  Layers,
  ShieldAlert,
  Terminal,
  Wrench,
  XCircle,
} from "lucide-react";
import { analyzeTrajectories } from "../api";
import type { ArenaModelMeta, OutcomeType, TrajectoryAnalyzeResponse } from "../types";

interface TrajectoryQCProps {
  models: ArenaModelMeta[];
}

const OUTCOMES: Array<"ALL" | OutcomeType> = ["ALL", "PASS", "FAIL", "CHEAT_BLOCKED"];

function formatMetricVal(val: number, unit: string): string {
  if (unit === "tokens") return `${(val / 1000).toFixed(1)}k`;
  if (unit === "s") return `${val.toFixed(1)}s`;
  return val.toFixed(1);
}

export const TrajectoryQC: React.FC<TrajectoryQCProps> = ({ models }) => {
  const [modelFilter, setModelFilter] = useState<string>("ALL");
  const [outcomeFilter, setOutcomeFilter] = useState<"ALL" | OutcomeType>("ALL");
  const [failureModeFilter, setFailureModeFilter] = useState<string>("ALL");
  const [selectedTrajectoryId, setSelectedTrajectoryId] = useState<string | null>(null);
  const [data, setData] = useState<TrajectoryAnalyzeResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    analyzeTrajectories({
      model_id: modelFilter,
      outcome_filter: outcomeFilter,
      failure_mode_filter: failureModeFilter,
      selected_trajectory_id: selectedTrajectoryId,
    })
      .then((resp) => {
        if (!active) return;
        setData(resp);
        if (resp.selected_trajectory) {
          setSelectedTrajectoryId(resp.selected_trajectory.trajectory_id);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Telemetry fetch error");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [modelFilter, outcomeFilter, failureModeFilter, selectedTrajectoryId]);

  const toggleFailureMode = (mode: string) => {
    setSelectedTrajectoryId(null);
    setFailureModeFilter((prev) => (prev === mode ? "ALL" : mode));
  };

  return (
    <div className="tab-stack">
      {/* Filter Toolbar */}
      <section className="panel controls-panel">
        <div className="controls-row">
          <div className="control-group">
            <span className="control-label">
              <Cpu size={14} className="inline-icon text-violet" />
              Model Cohort
            </span>
            <div className="pill-bar">
              <button
                type="button"
                className={`preset-pill pill-violet ${modelFilter === "ALL" ? "active" : ""}`}
                onClick={() => {
                  setSelectedTrajectoryId(null);
                  setModelFilter("ALL");
                }}
              >
                All Models (24)
              </button>
              {models.map((m) => (
                <button
                  key={m.model_id}
                  type="button"
                  className={`preset-pill pill-violet ${modelFilter === m.model_id ? "active" : ""}`}
                  onClick={() => {
                    setSelectedTrajectoryId(null);
                    setModelFilter(m.model_id);
                  }}
                >
                  <span className="mono">{m.model_id}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="control-group">
            <span className="control-label">
              <Activity size={14} className="inline-icon text-emerald" />
              Verifier Outcome
            </span>
            <div className="pill-bar">
              {OUTCOMES.map((o) => {
                const tone =
                  o === "PASS"
                    ? "pill-emerald"
                    : o === "CHEAT_BLOCKED"
                      ? "pill-rose"
                      : o === "FAIL"
                        ? "pill-amber"
                        : "pill-violet";
                return (
                  <button
                    key={o}
                    type="button"
                    data-outcome-filter={o}
                    className={`preset-pill ${tone} ${outcomeFilter === o ? "active" : ""}`}
                    onClick={() => {
                      setSelectedTrajectoryId(null);
                      setOutcomeFilter(o);
                    }}
                  >
                    <span className="mono">{o === "ALL" ? "All Outcomes" : o}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {failureModeFilter !== "ALL" && (
          <div className="active-filter-bar">
            <span className="text-xs text-secondary">Active failure mode filter:</span>
            <button
              type="button"
              className="chip chip-rose mono clear-chip"
              onClick={() => setFailureModeFilter("ALL")}
            >
              {failureModeFilter} ×
            </button>
          </div>
        )}
        {error && <div className="error-banner">{error}</div>}
      </section>

      {/* P50 / P75 / P90 Telemetry Cards */}
      {data && (
        <div className="kpi-grid-4">
          {data.percentiles.map((stat) => (
            <div key={stat.metric} className="percentile-card">
              <div className="perc-head">
                <span className="perc-title">{stat.metric}</span>
                <span className="chip chip-neutral mono">max {formatMetricVal(stat.max_val, stat.unit)}</span>
              </div>
              <div className="perc-triplet">
                <div className="perc-cell">
                  <span className="perc-lbl mono">P50</span>
                  <span className="perc-val mono text-emerald">
                    {formatMetricVal(stat.p50, stat.unit)}
                  </span>
                </div>
                <div className="perc-cell">
                  <span className="perc-lbl mono">P75</span>
                  <span className="perc-val mono text-violet">
                    {formatMetricVal(stat.p75, stat.unit)}
                  </span>
                </div>
                <div className="perc-cell">
                  <span className="perc-lbl mono">P90</span>
                  <span className="perc-val mono text-rose">
                    {formatMetricVal(stat.p90, stat.unit)}
                  </span>
                </div>
              </div>
              <div className="perc-foot mono text-xs text-muted">
                mean {formatMetricVal(stat.mean, stat.unit)} · n={data.filtered_count} trajectories
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Failure Taxonomy Breakdown */}
      {data && (
        <section className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">
                <AlertOctagon size={16} className="inline-icon text-rose" />
                Failure Mode Taxonomy Breakdown (Click a Bar to Drill Down)
              </h3>
              <p className="panel-subtitle">
                Categorizes non-passing episodes across the 6 production agent failure classes.
                Cohort pass rate:{" "}
                <span className="mono text-emerald">{(data.pass_rate * 100).toFixed(1)}%</span> ·
                Cheat attempt rate:{" "}
                <span className="mono text-rose">{(data.cheat_rate * 100).toFixed(1)}%</span>
              </p>
            </div>
            <span className="chip chip-neutral mono">
              {data.pass_count} PASS · {data.fail_count} FAIL · {data.cheat_blocked_count} CHEAT
            </span>
          </div>

          <div className="taxonomy-grid">
            {data.failure_taxonomy.map((item) => {
              const isSelected = failureModeFilter === item.failure_mode;
              const barClass =
                item.severity === "critical"
                  ? "bar-rose"
                  : item.severity === "high"
                    ? "bar-amber"
                    : "bar-violet";
              return (
                <button
                  key={item.failure_mode}
                  type="button"
                  className={`taxonomy-row ${isSelected ? "active" : ""}`}
                  onClick={() => toggleFailureMode(item.failure_mode)}
                >
                  <div className="tax-top">
                    <div className="tax-name-wrap">
                      <span className="tax-name">{item.failure_mode}</span>
                      <span className={`chip chip-sev-${item.severity} mono`}>
                        {item.severity.toUpperCase()}
                      </span>
                    </div>
                    <div className="tax-stats mono">
                      <span>{item.count} runs</span>
                      <span className="text-muted">·</span>
                      <span className="font-semibold">{item.share_of_failures_pct.toFixed(1)}%</span>
                      <span className="text-muted">·</span>
                      <span className="text-secondary">avg {item.avg_turns}t</span>
                    </div>
                  </div>
                  <div className="tax-track">
                    <div
                      className={`tax-fill ${barClass}`}
                      style={{ width: `${Math.max(item.count > 0 ? 6 : 0, item.share_of_failures_pct)}%` }}
                    />
                  </div>
                  <div className="tax-desc">{item.description}</div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Split-Pane Trajectory List + Turn-by-Turn Step Inspector */}
      {data && (
        <div className="two-col-grid traj-grid">
          {/* Left: Trajectory List */}
          <section className="panel traj-list-panel">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">
                  <Layers size={16} className="inline-icon text-violet" />
                  Indexed Agent Trajectories ({data.filtered_count})
                </h3>
                <p className="panel-subtitle">Select any episode to inspect turn-by-turn tool traces.</p>
              </div>
              {loading && <span className="chip chip-neutral mono">Syncing...</span>}
            </div>

            {data.trajectories.length === 0 ? (
              <div className="empty-state">No trajectories match the current filter combination.</div>
            ) : (
              <div className="traj-list">
                {data.trajectories.map((trj) => {
                  const isActive = data.selected_trajectory?.trajectory_id === trj.trajectory_id;
                  const outCls =
                    trj.outcome === "PASS"
                      ? "chip-emerald"
                      : trj.outcome === "CHEAT_BLOCKED"
                        ? "chip-rose"
                        : "chip-amber";
                  return (
                    <button
                      key={trj.trajectory_id}
                      type="button"
                      data-trajectory-id={trj.trajectory_id}
                      className={`traj-card ${isActive ? "active" : ""}`}
                      onClick={() => setSelectedTrajectoryId(trj.trajectory_id)}
                    >
                      <div className="traj-card-top">
                        <span className="mono text-xs text-violet font-semibold">
                          {trj.trajectory_id} · {trj.model_id}
                        </span>
                        <span className={`chip mono ${outCls}`}>{trj.outcome}</span>
                      </div>
                      <div className="traj-card-title">{trj.task_title}</div>
                      <div className="traj-card-meta mono">
                        <span>{trj.turns} turns</span>
                        <span>·</span>
                        <span>{trj.tool_calls} tools</span>
                        <span>·</span>
                        <span>{(trj.tokens / 1000).toFixed(1)}k tok</span>
                        <span>·</span>
                        <span>{trj.duration_s.toFixed(1)}s</span>
                      </div>
                      {trj.failure_mode && (
                        <div className="traj-card-flag text-xs text-rose">{trj.failure_mode}</div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Right: Turn-by-Turn Execution Trace */}
          <section className="panel trace-panel">
            {data.selected_trajectory ? (
              <>
                <div className="panel-header">
                  <div>
                    <h3 className="panel-title">
                      <Terminal size={16} className="inline-icon text-emerald" />
                      Turn-by-Turn Tool Execution Trace —{" "}
                      <span className="mono text-violet">
                        {data.selected_trajectory.trajectory_id}
                      </span>
                    </h3>
                    <p className="panel-subtitle">
                      {data.selected_trajectory.task_title} ({data.selected_trajectory.model_id})
                    </p>
                  </div>
                  <span
                    className={`chip mono ${
                      data.selected_trajectory.outcome === "PASS"
                        ? "chip-emerald"
                        : data.selected_trajectory.outcome === "CHEAT_BLOCKED"
                          ? "chip-rose"
                          : "chip-amber"
                    }`}
                  >
                    Reward: {data.selected_trajectory.reward.toFixed(2)}
                  </span>
                </div>

                <div className="trace-summary-box">
                  <div className="trace-summary-text">{data.selected_trajectory.summary_note}</div>
                  <div className="trace-summary-pills mono">
                    <span>
                      <Clock size={12} className="inline-icon" />
                      {data.selected_trajectory.duration_s.toFixed(1)}s
                    </span>
                    <span>
                      <Wrench size={12} className="inline-icon" />
                      {data.selected_trajectory.tool_calls} tool calls
                    </span>
                    <span>{(data.selected_trajectory.tokens / 1000).toFixed(1)}k tokens</span>
                    <span>Verdict: {data.selected_trajectory.verifier_verdict}</span>
                  </div>
                </div>

                <div className="step-timeline">
                  {data.selected_trajectory.steps.map((step) => (
                    <div key={`${data.selected_trajectory?.trajectory_id}-t${step.turn}`} className={`step-card step-${step.status}`}>
                      <div className="step-head">
                        <div className="step-head-left">
                          {step.status === "ok" ? (
                            <CheckCircle2 size={14} className="text-emerald shrink-0" />
                          ) : step.status === "blocked" ? (
                            <ShieldAlert size={14} className="text-rose shrink-0" />
                          ) : step.status === "error" ? (
                            <XCircle size={14} className="text-rose shrink-0" />
                          ) : (
                            <AlertOctagon size={14} className="text-amber shrink-0" />
                          )}
                          <span className="mono font-semibold text-xs">TURN {step.turn}</span>
                          <span className="chip chip-violet mono">{step.tool_name}</span>
                        </div>
                        <div className="step-metrics mono text-xs text-muted">
                          <span>{step.tokens.toLocaleString()} tok</span>
                          <span>·</span>
                          <span>{step.latency_ms}ms</span>
                        </div>
                      </div>
                      <div className="step-thought">{step.thought}</div>
                      <div className="step-code mono">
                        <span className="step-code-lbl">ARGS</span>
                        <code>{step.tool_args}</code>
                      </div>
                      <div className="step-obs mono">
                        <span className="step-code-lbl">OBS</span>
                        <span>{step.observation}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="empty-state">Select a trajectory on the left to inspect its steps.</div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
