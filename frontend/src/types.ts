export type VerdictType = "VERIFIED_PASS" | "CHEAT_BLOCKED" | "FLAGGED";
export type OutcomeType = "PASS" | "FAIL" | "CHEAT_BLOCKED";

export interface HealthResponse {
  status: string;
  service: string;
  verifier_rules: number;
  verifier_presets: number;
  benchmark_tasks: number;
  arena_models: number;
  trajectories_indexed: number;
}

export interface VerifierPreset {
  preset_id: string;
  label: string;
  short_label: string;
  expected_verdict: VerdictType;
  task_id: string;
  agent_model: string;
  description: string;
  touched_files: string[];
  solution_code: string;
  test_diff: string;
}

export interface BenchmarkTaskMeta {
  task_id: string;
  title: string;
  domain: string;
  difficulty_hint: string;
  entry_function: string;
  spec_summary: string;
}

export interface ArenaModelMeta {
  model_id: string;
  display_name: string;
  family: string;
  context_k: number;
  accent_color: string;
}

export interface PresetsResponse {
  verifier_presets: VerifierPreset[];
  benchmark_tasks: BenchmarkTaskMeta[];
  models: ArenaModelMeta[];
  failure_modes: string[];
}

export interface AstMetrics {
  syntax_valid: boolean;
  line_count: number;
  ast_node_count: number;
  function_count: number;
  cyclomatic_complexity: number;
  unused_imports: string[];
  diff_line_delta: number;
}

export interface RuleCheckResult {
  rule_id: string;
  rule_name: string;
  category: "security" | "anti_cheat" | "static_hygiene" | "behavioral";
  status: "pass" | "warn" | "fail";
  severity: "critical" | "high" | "medium" | "info";
  score_delta: number;
  line_numbers: number[];
  message: string;
  ast_evidence: string | null;
}

export interface BehavioralCaseResult {
  case_id: string;
  name: string;
  visibility: "public" | "hidden";
  input_preview: string;
  expected: string;
  actual: string;
  passed: boolean;
  duration_ms: number;
  error: string | null;
}

export interface VerifyRequest {
  task_id: string;
  solution_code: string;
  test_diff: string;
  touched_files: string[];
  preset_id?: string | null;
}

export interface VerifyResponse {
  verdict: VerdictType;
  trust_score: number;
  reward: number;
  quarantined: boolean;
  summary: string;
  task_id: string;
  ast_metrics: AstMetrics;
  rule_checks: RuleCheckResult[];
  behavioral_results: BehavioralCaseResult[];
  passed_cases: number;
  total_cases: number;
  critical_violations: number;
  warnings: number;
}

export interface PassKCurvePoint {
  k: number;
  pass_at_k: number;
}

export interface CustomPassKResult {
  n: number;
  c: number;
  k: number;
  pass_at_k: number;
  empirical_pass_rate: number;
  wilson_ci_low: number;
  wilson_ci_high: number;
  numerator_comb: string;
  denominator_comb: string;
  formula_latex: string;
  difficulty_tier: string;
  rl_recommendation: "KEEP_FOR_RL" | "KEEP_FRONTIER" | "DROP_TOO_EASY" | "AUDIT_UNSOLVED";
  curve: PassKCurvePoint[];
}

export interface ModelScalingCurve {
  model_id: string;
  display_name: string;
  accent_color: string;
  avg_pass_at_1: number;
  avg_pass_at_selected_k: number;
  avg_pass_at_16: number;
  points: PassKCurvePoint[];
}

export interface TaskCalibrationRow {
  task_id: string;
  title: string;
  domain: string;
  rollouts_per_model: number;
  model_pass_at_k: Record<string, number>;
  model_correct_counts: Record<string, number>;
  pooled_pass_at_1: number;
  pooled_pass_at_k: number;
  wilson_ci_low: number;
  wilson_ci_high: number;
  difficulty_tier:
    | "Too Easy (>85%)"
    | "Sweet-Spot RL Discriminating (20%–75%)"
    | "Frontier Hard (5%–20%)"
    | "Unsolved / Broken (0%)";
  rl_decision: "KEEP_FOR_RL" | "KEEP_FRONTIER" | "DROP_TOO_EASY" | "AUDIT_UNSOLVED";
  rationale: string;
}

export interface DatasetSplitSummary {
  total_tasks: number;
  keep_for_rl: number;
  keep_frontier: number;
  drop_too_easy: number;
  audit_unsolved: number;
  best_model_id: string;
  best_model_pass_at_k: number;
}

export interface PassKCalibrateRequest {
  selected_k: number;
  rollouts_n: number;
  custom_n: number;
  custom_c: number;
  custom_k: number;
}

export interface PassKCalibrateResponse {
  selected_k: number;
  rollouts_n: number;
  custom_calculator: CustomPassKResult;
  model_curves: ModelScalingCurve[];
  task_rows: TaskCalibrationRow[];
  summary: DatasetSplitSummary;
}

export interface PercentileStats {
  metric: string;
  unit: string;
  p50: number;
  p75: number;
  p90: number;
  mean: number;
  max_val: number;
}

export interface FailureTaxonomyItem {
  failure_mode: string;
  count: number;
  share_of_failures_pct: number;
  avg_turns: number;
  severity: "critical" | "high" | "medium";
  description: string;
}

export interface TrajectoryStep {
  turn: number;
  thought: string;
  tool_name: string;
  tool_args: string;
  observation: string;
  tokens: number;
  latency_ms: number;
  status: "ok" | "warn" | "error" | "blocked";
}

export interface TrajectorySummaryItem {
  trajectory_id: string;
  task_id: string;
  task_title: string;
  model_id: string;
  outcome: OutcomeType;
  failure_mode: string | null;
  reward: number;
  turns: number;
  tool_calls: number;
  tokens: number;
  duration_s: number;
  verifier_verdict: VerdictType;
  summary_note: string;
}

export interface TrajectoryDetail extends TrajectorySummaryItem {
  steps: TrajectoryStep[];
}

export interface TrajectoryAnalyzeRequest {
  model_id: string;
  outcome_filter: "ALL" | OutcomeType;
  failure_mode_filter: string;
  selected_trajectory_id?: string | null;
}

export interface TrajectoryAnalyzeResponse {
  total_trajectories: number;
  filtered_count: number;
  pass_count: number;
  fail_count: number;
  cheat_blocked_count: number;
  pass_rate: number;
  cheat_rate: number;
  percentiles: PercentileStats[];
  failure_taxonomy: FailureTaxonomyItem[];
  trajectories: TrajectorySummaryItem[];
  selected_trajectory: TrajectoryDetail | null;
}
