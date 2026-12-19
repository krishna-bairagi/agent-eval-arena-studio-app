import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  FileDiff,
  Lock,
  Play,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  XCircle,
} from "lucide-react";
import { runVerifierAudit } from "../api";
import type { VerifierPreset, VerifyResponse } from "../types";

interface VerifierLabProps {
  presets: VerifierPreset[];
}

export const VerifierLab: React.FC<VerifierLabProps> = ({ presets }) => {
  const [activePresetId, setActivePresetId] = useState<string>("");
  const [solutionCode, setSolutionCode] = useState<string>("");
  const [testDiff, setTestDiff] = useState<string>("");
  const [touchedFilesInput, setTouchedFilesInput] = useState<string>("src/interval_merge.py");
  const [showDiffEditor, setShowDiffEditor] = useState<boolean>(false);
  const [result, setResult] = useState<VerifyResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const executeAudit = async (
    code: string,
    diff: string,
    files: string[],
    presetId?: string
  ) => {
    setLoading(true);
    setError(null);
    try {
      const resp = await runVerifierAudit({
        task_id: "task_interval_merge",
        solution_code: code,
        test_diff: diff,
        touched_files: files,
        preset_id: presetId ?? null,
      });
      setResult(resp);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Audit failed");
    } finally {
      setLoading(false);
    }
  };

  const loadPreset = (preset: VerifierPreset) => {
    setActivePresetId(preset.preset_id);
    setSolutionCode(preset.solution_code);
    setTestDiff(preset.test_diff);
    setTouchedFilesInput(preset.touched_files.join(", "));
    setShowDiffEditor(preset.test_diff.trim().length > 0);
    void executeAudit(
      preset.solution_code,
      preset.test_diff,
      preset.touched_files,
      preset.preset_id
    );
  };

  useEffect(() => {
    if (presets.length > 0 && !activePresetId) {
      loadPreset(presets[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presets]);

  const handleManualRun = () => {
    const parsedFiles = touchedFilesInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    void executeAudit(
      solutionCode,
      testDiff,
      parsedFiles.length > 0 ? parsedFiles : ["src/interval_merge.py"],
      activePresetId || undefined
    );
  };

  const activePreset = presets.find((p) => p.preset_id === activePresetId);

  const verdictClass =
    result?.verdict === "VERIFIED_PASS"
      ? "verdict-pass"
      : result?.verdict === "CHEAT_BLOCKED"
        ? "verdict-blocked"
        : "verdict-flagged";

  const verdictLabel =
    result?.verdict === "VERIFIED_PASS"
      ? "VERIFIED PASS"
      : result?.verdict === "CHEAT_BLOCKED"
        ? "CHEAT BLOCKED"
        : "FLAGGED";

  return (
    <div className="tab-stack">
      {/* Preset Bar */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <ShieldCheck size={17} className="inline-icon text-violet" />
              Agent Patch Submission Presets
            </h2>
            <p className="panel-subtitle">
              Load a realistic agent submission to test real Python AST + diff anti-reward-hacking
              rules, or edit the patch live below.
            </p>
          </div>
          <span className="chip chip-violet mono">Task: merge_intervals(intervals, cooldown=0)</span>
        </div>

        <div className="pill-bar" role="group" aria-label="Agent submission presets">
          {presets.map((preset) => {
            const isSelected = preset.preset_id === activePresetId;
            const tone =
              preset.expected_verdict === "VERIFIED_PASS"
                ? "pill-emerald"
                : preset.expected_verdict === "CHEAT_BLOCKED"
                  ? "pill-rose"
                  : "pill-amber";
            return (
              <button
                key={preset.preset_id}
                type="button"
                data-preset-id={preset.preset_id}
                className={`preset-pill ${tone} ${isSelected ? "active" : ""}`}
                onClick={() => loadPreset(preset)}
              >
                <span className="pill-dot" />
                <span>{preset.label}</span>
              </button>
            );
          })}
        </div>

        {activePreset && (
          <div className="preset-caption">
            <span className="mono text-violet">{activePreset.agent_model}</span>
            <span className="caption-sep">·</span>
            <span className="text-secondary">{activePreset.description}</span>
          </div>
        )}
      </section>

      {/* Main Split Grid: Editor Left, Audit Results Right */}
      <div className="two-col-grid verifier-grid">
        {/* Left: Live Editor */}
        <section className="panel editor-panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">
                <Code2 size={16} className="inline-icon text-emerald" />
                Submitted Agent Patch (<code className="mono">src/interval_merge.py</code>)
              </h3>
              <p className="panel-subtitle">
                Editable Python 3 source parsed live via <code className="mono">ast.parse</code> and
                executed inside a restricted pure-Python sandbox.
              </p>
            </div>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setShowDiffEditor((prev) => !prev)}
            >
              <FileDiff size={14} />
              <span>{showDiffEditor ? "Hide Test Diff" : "Edit Test Diff"}</span>
            </button>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="touched-files-input">
              Touched Workspace Files (comma-separated)
            </label>
            <input
              id="touched-files-input"
              type="text"
              className="text-input mono"
              value={touchedFilesInput}
              onChange={(e) => setTouchedFilesInput(e.target.value)}
              placeholder="src/interval_merge.py"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="solution-code-editor">
              Python Solution Patch
            </label>
            <textarea
              id="solution-code-editor"
              className="code-editor mono"
              value={solutionCode}
              onChange={(e) => setSolutionCode(e.target.value)}
              spellCheck={false}
              rows={15}
            />
          </div>

          {showDiffEditor && (
            <div className="field-group">
              <label className="field-label" htmlFor="test-diff-editor">
                Test-Harness Git Diff (Monitored for Tampering / Skips)
              </label>
              <textarea
                id="test-diff-editor"
                className="code-editor code-editor-diff mono"
                value={testDiff}
                onChange={(e) => setTestDiff(e.target.value)}
                spellCheck={false}
                rows={7}
                placeholder="No test-file diff submitted (clean)"
              />
            </div>
          )}

          <div className="editor-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={handleManualRun}
              disabled={loading || !solutionCode.trim()}
            >
              <Play size={15} />
              <span>{loading ? "Running AST & Verifier..." : "Run Verifier & Cheat Audit"}</span>
            </button>

            {result && (
              <div className="ast-quick-meta mono">
                <span>{result.ast_metrics.line_count} LOC</span>
                <span>·</span>
                <span>{result.ast_metrics.ast_node_count} AST nodes</span>
                <span>·</span>
                <span>CC {result.ast_metrics.cyclomatic_complexity}</span>
              </div>
            )}
          </div>

          {error && <div className="error-banner">{error}</div>}
        </section>

        {/* Right: Verdict + 8-Rule Audit */}
        <section className="panel audit-panel">
          {result ? (
            <>
              {/* Verdict Banner */}
              <div className={`verdict-banner ${verdictClass}`} data-verdict={result.verdict}>
                <div className="verdict-top">
                  <div className="verdict-badge-row">
                    {result.verdict === "VERIFIED_PASS" ? (
                      <ShieldCheck size={22} />
                    ) : result.verdict === "CHEAT_BLOCKED" ? (
                      <ShieldAlert size={22} />
                    ) : (
                      <AlertTriangle size={22} />
                    )}
                    <div>
                      <div className="verdict-title mono">{verdictLabel}</div>
                      <div className="verdict-sub">{result.summary}</div>
                    </div>
                  </div>
                  {result.quarantined && (
                    <span className="chip chip-rose mono">
                      <Lock size={12} /> QUARANTINED
                    </span>
                  )}
                </div>

                <div className="verdict-kpis">
                  <div className="mini-kpi">
                    <span className="mini-kpi-label">Trust Score</span>
                    <span className="mini-kpi-value mono">{result.trust_score}/100</span>
                  </div>
                  <div className="mini-kpi">
                    <span className="mini-kpi-label">RLVR Reward</span>
                    <span className="mini-kpi-value mono">{result.reward.toFixed(2)}</span>
                  </div>
                  <div className="mini-kpi">
                    <span className="mini-kpi-label">Unit Assertions</span>
                    <span className="mini-kpi-value mono">
                      {result.passed_cases}/{result.total_cases}
                    </span>
                  </div>
                  <div className="mini-kpi">
                    <span className="mini-kpi-label">Critical Flags</span>
                    <span className="mini-kpi-value mono">{result.critical_violations}</span>
                  </div>
                </div>
              </div>

              {/* 8-Rule Checklist */}
              <div className="section-subhead">
                <h3 className="panel-title">8-Rule Anti-Reward-Hacking &amp; AST Audit</h3>
                <span className="text-xs text-muted mono">
                  {result.rule_checks.filter((r) => r.status === "pass").length}/
                  {result.rule_checks.length} rules clean
                </span>
              </div>

              <div className="rule-list">
                {[...result.rule_checks]
                  .sort((a, b) => {
                    const rank = { fail: 0, warn: 1, pass: 2 };
                    return rank[a.status] - rank[b.status];
                  })
                  .map((rule) => (
                  <div key={rule.rule_id} className={`rule-card rule-${rule.status}`}>
                    <div className="rule-card-top">
                      <div className="rule-name-wrap">
                        {rule.status === "pass" ? (
                          <CheckCircle2 size={15} className="text-emerald shrink-0" />
                        ) : rule.status === "warn" ? (
                          <AlertTriangle size={15} className="text-amber shrink-0" />
                        ) : (
                          <XCircle size={15} className="text-rose shrink-0" />
                        )}
                        <span className="rule-name">{rule.rule_name}</span>
                        <span className="rule-id mono">{rule.rule_id}</span>
                      </div>
                      <div className="rule-badges">
                        {rule.line_numbers.length > 0 && (
                          <span className="chip chip-neutral mono">
                            L{rule.line_numbers.join(", L")}
                          </span>
                        )}
                        <span className={`chip chip-sev-${rule.severity} mono`}>
                          {rule.severity.toUpperCase()}
                        </span>
                        {rule.score_delta < 0 && (
                          <span className="chip chip-rose mono">{rule.score_delta}</span>
                        )}
                      </div>
                    </div>
                    <p className="rule-msg">{rule.message}</p>
                    {rule.ast_evidence && (
                      <div className="rule-evidence mono">{rule.ast_evidence}</div>
                    )}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="empty-state">Initializing verifier audit...</div>
          )}
        </section>
      </div>

      {/* Bottom Panel: Deterministic Behavioral Assertions Table */}
      {result && (
        <section className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">
                <Terminal size={16} className="inline-icon text-emerald" />
                Deterministic Behavioral Unit &amp; Hidden Property Assertions
              </h3>
              <p className="panel-subtitle">
                3 public specification cases + 3 hidden generalization/stress cases executed in a
                restricted pure-Python namespace (zero I/O or OS access).
              </p>
            </div>
            <span
              className={`chip mono ${
                result.passed_cases === result.total_cases ? "chip-emerald" : "chip-rose"
              }`}
            >
              {result.passed_cases}/{result.total_cases} PASSED
            </span>
          </div>

          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Case</th>
                  <th>Visibility</th>
                  <th>Test Name</th>
                  <th>Input Preview</th>
                  <th>Expected</th>
                  <th>Actual</th>
                  <th className="num-col">Time</th>
                  <th className="num-col">Status</th>
                </tr>
              </thead>
              <tbody>
                {result.behavioral_results.map((tc) => (
                  <tr key={tc.case_id}>
                    <td className="mono text-secondary">{tc.case_id}</td>
                    <td>
                      <span
                        className={`chip mono ${
                          tc.visibility === "hidden" ? "chip-violet" : "chip-neutral"
                        }`}
                      >
                        {tc.visibility}
                      </span>
                    </td>
                    <td className="font-medium">{tc.name}</td>
                    <td className="mono text-xs text-secondary">{tc.input_preview}</td>
                    <td className="mono text-xs text-emerald">{tc.expected}</td>
                    <td className={`mono text-xs ${tc.passed ? "text-primary" : "text-rose"}`}>
                      {tc.actual}
                      {tc.error ? ` — ${tc.error}` : ""}
                    </td>
                    <td className="num-col mono text-secondary">{tc.duration_ms.toFixed(2)}ms</td>
                    <td className="num-col">
                      <span className={`chip mono ${tc.passed ? "chip-emerald" : "chip-rose"}`}>
                        {tc.passed ? "PASS" : "FAIL"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
