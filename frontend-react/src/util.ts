import type { Run } from "./types";

export const fmtCost = (c?: number | null) => "$" + (c || 0).toFixed(c && c < 0.1 ? 3 : 2);
export const fmtInt = (n?: number | null) => (n || 0).toLocaleString();

export function timeAgo(ts?: number | null): string {
  if (!ts) return "";
  const s = Math.max(0, Date.now() / 1000 - ts);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(ts * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function clock(ts?: number | null): string {
  if (!ts) return "";
  return new Date(ts * 1000).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function duration(from?: number | null, to?: number | null): string {
  if (!from) return "";
  const s = Math.max(0, Math.round((to || Date.now() / 1000) - from));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

export const STATUS_LABEL: Record<string, string> = {
  running: "Running",
  awaiting_approval: "Waiting for you",
  completed: "Complete",
  failed: "Failed",
  cancelled: "Cancelled",
  budget_exceeded: "Budget reached",
  interrupted: "Interrupted",
};

export const STATUS_TONE: Record<string, string> = {
  running: "info",
  awaiting_approval: "warn",
  completed: "ok",
  failed: "bad",
  cancelled: "muted",
  budget_exceeded: "warn",
  interrupted: "bad",
};

export function testsLabel(r: Pick<Run, "tests_passed">): [string, string] {
  if (r.tests_passed === 1) return ["Tests passing", "ok"];
  if (r.tests_passed === 0) return ["Tests failing", "bad"];
  return ["Tests not run", "muted"];
}

/** Split a task into a headline (first sentence) and the rest. */
export function splitTask(task: string): [string, string] {
  const t = task.trim();
  const m = t.match(/^(.{12,160}?[.!?])(\s+|$)([\s\S]*)$/);
  if (m) return [m[1], m[3].trim()];
  return t.length > 140 ? [t.slice(0, 137).trimEnd() + "…", t] : [t, ""];
}

export function download(name: string, text: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export const isTyping = (el: EventTarget | null) => {
  const t = el as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
};

export const looksLikeSecret = (v: string) => /^(sk-|AIza|ghp_|gho_|ghs_|github_pat_|xox[bp]-)/.test(v.trim());

export const pad2 = (n: number) => String(n).padStart(2, "0");
