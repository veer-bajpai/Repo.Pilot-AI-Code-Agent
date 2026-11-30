export type User = { id: string; email: string; name: string; plan: string; email_verified: boolean };

export type Demo = { id: string; title: string; description: string; task: string };

export type Limits = {
  max_steps: number;
  max_cost_usd: number;
  max_files_changed: number;
  max_changed_lines: number;
  test_timeout_s: number;
  auto_confidence_threshold: number;
  sessions_per_owner: number;
  runs_per_ip_per_hour: number;
};

export type Config = {
  version: string;
  demos: Demo[];
  provider: string;
  model: string;
  ai_available: boolean;
  public_mode: boolean;
  auth_required: boolean;
  allow_local_paths: boolean;
  allowed_hosts: string[];
  git_available: boolean;
  oauth_providers?: string[];
  email_delivery?: boolean;
  limits: Limits;
};

export type AiStatus = { available: boolean; reason?: string; model?: string; checked: boolean };

export type Analysis = {
  demo_id?: string;
  files?: number;
  languages?: { language: string; files: number }[];
  test_command?: string | null;
  host?: string;
  owner?: string;
  repo?: string;
  default_branch?: string;
};

export type Session = {
  id: string;
  source: string;
  name: string;
  kind: "demo" | "repo" | "local";
  status: "cloning" | "ready" | "error";
  error?: string | null;
  analysis?: Analysis | null;
  base_commit?: string | null;
  created_at: number;
  runs?: Run[];
};

export type RunStatus = "running" | "awaiting_approval" | "completed" | "failed" | "cancelled" | "budget_exceeded" | "interrupted";

export type Run = {
  id: string;
  session_id: string;
  task: string;
  approval_mode: "ask" | "auto";
  llm_kind: "live" | "simulated";
  model?: string | null;
  status: RunStatus;
  summary?: string | null;
  error?: string | null;
  steps: number;
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
  files_changed: number;
  lines_changed: number;
  tests_passed?: number | null;
  has_diff?: boolean;
  created_at: number;
  finished_at?: number | null;
};

export type RunEvent = { id: number; run_id: string; ts: number; kind: string; data: Record<string, any> };

export type DiffFile = { path: string; added: number; removed: number };

export type SearchHit = { path: string; start_line: number; end_line: number; score: number; snippet: string };

export type Stats = { runs: number; completed: number; tests_passed: number; cost_usd: number; lines_changed: number };

export type Usage = { plan: string; limit: number; runs: number; cost_usd: number };

export type ApiKey = { id: string; name: string; created_at: string };

export const TERMINAL: ReadonlySet<string> = new Set(["completed", "failed", "cancelled", "budget_exceeded", "interrupted"]);
