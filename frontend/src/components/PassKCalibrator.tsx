import React, { useEffect, useState } from "react";
import {
  Activity,
  Calculator,
  CheckCircle2,
  Filter,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { calibratePassK } from "../api";
import type { ArenaModelMeta, PassKCalibrateResponse } from "../types";

interface PassKCalibratorProps {
  models: ArenaModelMeta[];
}

const K_OPTIONS = [1, 3, 5, 8, 16];
const N_OPTIONS = [16, 32, 64];

function fmtPct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

function decisionMeta(decision: string): { label: string; cls: string } {
  switch (decision) {
    case "KEEP_FOR_RL":
      return { label: "KEEP FOR RL", cls: "chip-emerald" };
    case "KEEP_FRONTIER":
      return { label: "KEEP (FRONTIER)", cls: "chip-violet" };
    case "DROP_TOO_EASY":
      return { label: "DROP (TOO EASY)", cls: "chip-amber" };
    default:
      return { label: "AUDIT (UNSOLVED)", cls: "chip-rose" };
  }
}

function tierClass(tier: string): string {
  if (tier.includes("Sweet-Spot")) return "text-emerald";
  if (tier.includes("Frontier")) return "text-violet";
  if (tier.includes("Too Easy")) return "text-amber";
  return "text-rose";
}

export const PassKCalibrator: React.FC<PassKCalibratorProps> = ({ models }) => {
  const [selectedK, setSelectedK] = useState<number>(5);
  const [rolloutsN, setRolloutsN] = useState<number>(32);
  const [customN, setCustomN] = useState<number>(32);
  const [customC, setCustomC] = useState<number>(8);
  const [customK, setCustomK] = useState<number>(5);
  const [data, setData] = useState<PassKCalibrateResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    calibratePassK({
      selected_k: selectedK,
      rollouts_n: rolloutsN,
      custom_n: customN,
      custom_c: Math.min(customC, customN),
      custom_k: Math.min(customK, customN),
    })
      .then((resp) => {
        if (active) setData(resp);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Calibration error");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedK, rolloutsN, customN, customC, customK]);

  // SVG Chart dimensions
  const chartW = 620;
  const chartH = 260;
  const padL = 46;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const xScale = (k: number) => {
    const maxK = 16;
    return padL + ((k - 1) / (maxK - 1)) * plotW;
  };
  const yScale = (val: number) => padT + (1 - val) * plotH;

  return (
    <div className="tab-stack">
      {/* KPI Summary Strip */}
      {data && (
        <div className="kpi-grid-5">
          <div className="kpi-card kpi-emerald">
            <span className="kpi-label">Sweet-Spot RL Tasks</span>
            <span className="kpi-value mono">{data.summary.keep_for_rl} / {data.summary.total_tasks}</span>
            <span className="kpi-foot">20%–75% pass@1 contrast</span>
          </div>
          <div className="kpi-card kpi-violet">
            <span className="kpi-label">Frontier Hard Tasks</span>
            <span className="kpi-value mono">{data.summary.keep_frontier}</span>
            <span className="kpi-foot">5%–20% sparse signal</span>
          </div>
          <div className="kpi-card kpi-amber">
            <span className="kpi-label">Drop (Too Easy)</span>
            <span className="kpi-value mono">{data.summary.drop_too_easy}</span>
            <span className="kpi-foot">&gt;85% ceiling saturation</span>
          </div>
          <div className="kpi-card kpi-rose">
            <span className="kpi-label">Audit (Unsolved)</span>
            <span className="kpi-value mono">{data.summary.audit_unsolved}</span>
            <span className="kpi-foot">0% pass — check fixture</span>
          </div>
          <div className="kpi-card kpi-neutral">
            <span className="kpi-label">Leader @ pass@{data.selected_k}</span>
            <span className="kpi-value mono">{fmtPct(data.summary.best_model_pass_at_k)}</span>
            <span className="kpi-foot mono text-violet">{data.summary.best_model_id}</span>
          </div>
        </div>
      )}

      {/* Controls Bar */}
      <section className="panel controls-panel">
        <div className="controls-row">
          <div className="control-group">
            <span className="control-label">
              <SlidersHorizontal size={14} className="inline-icon text-violet" />
              Active Metric (<span className="mono">pass@k</span>)
            </span>
            <div className="pill-bar">
              {K_OPTIONS.map((k) => (
                <button
                  key={k}
                  type="button"
                  data-k-option={k}
                  className={`preset-pill pill-violet ${selectedK === k ? "active" : ""}`}
                  onClick={() => setSelectedK(k)}
                >
                  <span className="mono">pass@{k}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="control-group">
            <span className="control-label">
              <Activity size={14} className="inline-icon text-emerald" />
              Rollout Budget (<span className="mono">n</span> per model)
            </span>
            <div className="pill-bar">
              {N_OPTIONS.map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`preset-pill pill-emerald ${rolloutsN === n ? "active" : ""}`}
                  onClick={() => setRolloutsN(n)}
                >
                  <span className="mono">n = {n}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
        {error && <div className="error-banner">{error}</div>}
      </section>

      {/* Split Row: Custom Calculator + SVG Scaling Curves */}
      {data && (
        <div className="two-col-grid passk-grid">
          {/* Custom Unbiased Pass@k Calculator */}
          <section className="panel">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">
                  <Calculator size={16} className="inline-icon text-violet" />
                  Exact Unbiased <span className="mono">pass@k</span> Calculator
                </h3>
                <p className="panel-subtitle">
                  Chen et al. (2021) combinatorial estimator via arbitrary-precision{" "}
                  <code className="mono">math.comb</code> + Wilson 95% CI.
                </p>
              </div>
              {loading && <span className="chip chip-neutral mono">Updating...</span>}
            </div>

            <div className="calc-sliders">
              <div className="slider-row">
                <div className="slider-head">
                  <label htmlFor="custom-n-slider">Total Rollouts (n)</label>
                  <span className="mono text-violet font-semibold">{customN}</span>
                </div>
                <input
                  id="custom-n-slider"
                  type="range"
                  min={8}
                  max={128}
                  step={1}
                  value={customN}
                  onChange={(e) => {
                    const nextN = Number(e.target.value);
                    setCustomN(nextN);
                    if (customC > nextN) setCustomC(nextN);
                    if (customK > nextN) setCustomK(nextN);
                  }}
                />
              </div>

              <div className="slider-row">
                <div className="slider-head">
                  <label htmlFor="custom-c-slider">Verified Correct Rollouts (c)</label>
                  <span className="mono text-emerald font-semibold">
                    {Math.min(customC, customN)} / {customN}
                  </span>
                </div>
                <input
                  id="custom-c-slider"
                  type="range"
                  min={0}
                  max={customN}
                  step={1}
                  value={Math.min(customC, customN)}
                  onChange={(e) => setCustomC(Number(e.target.value))}
                />
              </div>

              <div className="slider-row">
                <div className="slider-head">
                  <label htmlFor="custom-k-slider">Target Attempts (k)</label>
                  <span className="mono text-amber font-semibold">{Math.min(customK, customN)}</span>
                </div>
                <input
                  id="custom-k-slider"
                  type="range"
                  min={1}
                  max={Math.min(32, customN)}
                  step={1}
                  value={Math.min(customK, customN)}
                  onChange={(e) => setCustomK(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="calc-output-box">
              <div className="calc-main-stat">
                <div>
                  <div className="text-xs text-muted mono">
                    UNBIASED pass@{data.custom_calculator.k}
                  </div>
                  <div className="calc-big-val mono">
                    {fmtPct(data.custom_calculator.pass_at_k)}
                  </div>
                </div>
                <div className="calc-badges-right">
                  <span
                    className={`chip mono ${
                      decisionMeta(data.custom_calculator.rl_recommendation).cls
                    }`}
                  >
                    {decisionMeta(data.custom_calculator.rl_recommendation).label}
                  </span>
                  <span className="text-xs text-secondary mono">
                    Wilson 95% CI: [{fmtPct(data.custom_calculator.wilson_ci_low)},{" "}
                    {fmtPct(data.custom_calculator.wilson_ci_high)}]
                  </span>
                </div>
              </div>

              <div className="formula-box mono">
                <div>
                  pass@{data.custom_calculator.k} = {data.custom_calculator.formula_latex}
                </div>
                <div className="text-muted">
                  = 1 - ({data.custom_calculator.numerator_comb} /{" "}
                  {data.custom_calculator.denominator_comb})
                </div>
              </div>

              <div className="mini-curve-bars">
                {data.custom_calculator.curve.slice(0, 6).map((pt) => (
                  <div key={pt.k} className="mini-bar-col">
                    <div className="mini-bar-val mono">{Math.round(pt.pass_at_k * 100)}%</div>
                    <div className="mini-bar-track">
                      <div
                        className="mini-bar-fill"
                        style={{ height: `${Math.max(4, pt.pass_at_k * 100)}%` }}
                      />
                    </div>
                    <div className="mini-bar-lbl mono">@{pt.k}</div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Multi-Model Pass@k Scaling Curve SVG */}
          <section className="panel">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">
                  <TrendingUp size={16} className="inline-icon text-emerald" />
                  Multi-Model Scaling Curves (<span className="mono">pass@1 → pass@16</span>)
                </h3>
                <p className="panel-subtitle">
                  Macro-averaged unbiased <span className="mono">pass@k</span> across all 8 SWE/ML
                  benchmark tasks (<span className="mono">n={data.rollouts_n}</span> rollouts/task).
                </p>
              </div>
              <span className="chip chip-violet mono">Active k={data.selected_k}</span>
            </div>

            <div className="svg-chart-wrap">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="scaling-svg"
                role="img"
                aria-label="Multi-model pass at k scaling curves"
              >
                {/* Horizontal Gridlines */}
                {[0, 0.25, 0.5, 0.75, 1.0].map((tick) => {
                  const y = yScale(tick);
                  return (
                    <g key={tick}>
                      <line
                        x1={padL}
                        x2={chartW - padR}
                        y1={y}
                        y2={y}
                        stroke="rgba(148,163,184,0.14)"
                        strokeDasharray="3 4"
                      />
                      <text
                        x={padL - 8}
                        y={y + 4}
                        textAnchor="end"
                        fill="#94a3b8"
                        fontSize="11"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {Math.round(tick * 100)}%
                      </text>
                    </g>
                  );
                })}

                {/* X-axis ticks */}
                {[1, 3, 5, 8, 12, 16].map((k) => {
                  const x = xScale(k);
                  const isActive = k === data.selected_k;
                  return (
                    <g key={k}>
                      <line
                        x1={x}
                        x2={x}
                        y1={padT}
                        y2={chartH - padB}
                        stroke={isActive ? "rgba(167,139,250,0.55)" : "rgba(148,163,184,0.08)"}
                        strokeWidth={isActive ? 1.5 : 1}
                        strokeDasharray={isActive ? "4 3" : undefined}
                      />
                      <text
                        x={x}
                        y={chartH - 12}
                        textAnchor="middle"
                        fill={isActive ? "#c4b5fd" : "#94a3b8"}
                        fontSize="11"
                        fontWeight={isActive ? 600 : 400}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        @{k}
                      </text>
                    </g>
                  );
                })}

                {/* Model Curves */}
                {data.model_curves.map((curve) => {
                  const d = curve.points
                    .map(
                      (pt, idx) =>
                        `${idx === 0 ? "M" : "L"} ${xScale(pt.k).toFixed(1)} ${yScale(
                          pt.pass_at_k
                        ).toFixed(1)}`
                    )
                    .join(" ");
                  return (
                    <g key={curve.model_id}>
                      <path
                        d={d}
                        fill="none"
                        stroke={curve.accent_color}
                        strokeWidth={2.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {curve.points.map((pt) => (
                        <circle
                          key={`${curve.model_id}-${pt.k}`}
                          cx={xScale(pt.k)}
                          cy={yScale(pt.pass_at_k)}
                          r={pt.k === data.selected_k ? 5 : 3}
                          fill={pt.k === data.selected_k ? curve.accent_color : "#090c14"}
                          stroke={curve.accent_color}
                          strokeWidth={2}
                        />
                      ))}
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Model Legend Cards */}
            <div className="legend-grid">
              {data.model_curves.map((m) => (
                <div key={m.model_id} className="legend-card">
                  <div className="legend-top">
                    <span
                      className="legend-swatch"
                      style={{ backgroundColor: m.accent_color }}
                    />
                    <span className="legend-name mono">{m.display_name}</span>
                  </div>
                  <div className="legend-metrics mono">
                    <span>p@1: {fmtPct(m.avg_pass_at_1)}</span>
                    <span className="text-primary font-semibold">
                      p@{data.selected_k}: {fmtPct(m.avg_pass_at_selected_k)}
                    </span>
                    <span>p@16: {fmtPct(m.avg_pass_at_16)}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* 8-Task Difficulty Calibration & RL Dataset Filter Table */}
      {data && (
        <section className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">
                <Filter size={16} className="inline-icon text-violet" />
                8-Task Difficulty Calibration &amp; RLVR Dataset Curation Table
              </h3>
              <p className="panel-subtitle">
                Separates RLVR sweet-spot discriminating tasks (20%–75%) from ceiling-saturated
                tasks (&gt;85%) and broken/unsolved fixtures (0%).
              </p>
            </div>
            <span className="chip chip-emerald mono">
              <Sparkles size={12} /> {data.summary.keep_for_rl + data.summary.keep_frontier} /{" "}
              {data.summary.total_tasks} Retained
            </span>
          </div>

          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Benchmark Task</th>
                  {models.map((m) => (
                    <th key={m.model_id} className="num-col">
                      {m.model_id.replace("Frontier-", "F-").replace("Open-70B-", "O70B-")}
                      <div className="th-sub mono">pass@{data.selected_k}</div>
                    </th>
                  ))}
                  <th className="num-col">
                    Pooled p@1
                    <div className="th-sub mono">95% Wilson CI</div>
                  </th>
                  <th>Difficulty Tier</th>
                  <th className="num-col">RL Dataset Action</th>
                </tr>
              </thead>
              <tbody>
                {data.task_rows.map((row) => {
                  const dec = decisionMeta(row.rl_decision);
                  return (
                    <tr key={row.task_id}>
                      <td>
                        <div className="font-semibold">{row.title}</div>
                        <div className="text-xs text-muted">
                          <span className="mono">{row.task_id}</span> · {row.domain}
                        </div>
                      </td>
                      {models.map((m) => (
                        <td key={m.model_id} className="num-col mono">
                          <div className="font-semibold">
                            {fmtPct(row.model_pass_at_k[m.model_id] ?? 0)}
                          </div>
                          <div className="text-xs text-muted">
                            {row.model_correct_counts[m.model_id] ?? 0}/{row.rollouts_per_model}
                          </div>
                        </td>
                      ))}
                      <td className="num-col mono">
                        <div className="font-semibold">{fmtPct(row.pooled_pass_at_1)}</div>
                        <div className="text-xs text-muted">
                          [{Math.round(row.wilson_ci_low * 100)}–{Math.round(row.wilson_ci_high * 100)}%]
                        </div>
                      </td>
                      <td>
                        <div className={`font-medium text-xs ${tierClass(row.difficulty_tier)}`}>
                          {row.difficulty_tier}
                        </div>
                        <div className="text-xs text-muted rationale-cell">{row.rationale}</div>
                      </td>
                      <td className="num-col">
                        <span className={`chip mono ${dec.cls}`}>
                          <CheckCircle2 size={11} /> {dec.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
