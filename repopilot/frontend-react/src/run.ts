import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";
import { TERMINAL, type Run, type RunEvent } from "./types";

/* ------------------------------------------------------------------ polling */
/** One polling loop per run. Cursor lives in a ref, so no stale closures and no duplicate events. */
export function useRunEvents(rid: string | undefined) {
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string>("");
  const cursor = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const gen = useRef(0);
  const kick = useRef<() => void>(() => {});

  useEffect(() => {
    const my = ++gen.current;
    cursor.current = 0;
    setEvents([]);
    setRun(null);
    setError("");
    if (!rid) return;
    let stopped = false;
    const ctrl = new AbortController();

    const tick = async () => {
      window.clearTimeout(timer.current);
      if (stopped) return;
      let delay = 800;
      try {
        const data = await api<{ run: Run; events: RunEvent[] }>(`/api/runs/${rid}/events?after=${cursor.current}`, { signal: ctrl.signal });
        if (stopped || my !== gen.current) return;
        setRun(data.run);
        if (data.events.length) {
          cursor.current = data.events[data.events.length - 1].id;
          setEvents((prev) => {
            const seen = new Set(prev.map((e) => e.id));
            return [...prev, ...data.events.filter((e) => !seen.has(e.id))];
          });
        }
        setError("");
        if (TERMINAL.has(data.run.status) && data.events.length === 0) return; // finished and drained
        delay = data.events.length ? 350 : data.run.status === "awaiting_approval" ? 1500 : 800;
      } catch (e) {
        if ((e as Error).name === "AbortError" || stopped) return;
        if (e instanceof ApiError && e.status === 404) {
          setError("This run no longer exists.");
          return;
        }
        setError((e as Error).message);
        delay = 3000;
      }
      if (document.hidden) delay = Math.max(delay, 4000);
      timer.current = window.setTimeout(tick, delay);
    };
    kick.current = () => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(tick, 60);
    };
    const onVis = () => !document.hidden && kick.current();
    document.addEventListener("visibilitychange", onVis);
    tick();
    return () => {
      stopped = true;
      ctrl.abort();
      window.clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [rid]);

  const poke = useCallback(() => kick.current(), []);
  return { events, run, setRun, error, poke };
}

/* ------------------------------------------------------------------ timeline model */
export type Gate = {
  approval_id: string;
  tool: string;
  target?: string;
  preview: string;
  reason: string;
  confidence?: number | null;
  protected?: boolean;
  decided?: { approved: boolean; note: string };
  ts: number;
};
export type Step = {
  kind: "step";
  key: string;
  tool: string;
  args: Record<string, any>;
  ts: number;
  result?: { ok: boolean; output: string };
  refused?: string;
  auto?: string;
  gate?: Gate;
  plan?: string[];
};
export type Item =
  | { kind: "start"; key: string; ts: number; data: Record<string, any> }
  | { kind: "message"; key: string; ts: number; text: string }
  | Step
  | { kind: "finished"; key: string; ts: number; data: Record<string, any> };

export type Usage = { steps: number; tokens_in: number; tokens_out: number; cost_usd: number; files_changed: number; lines_changed: number };

export function buildTimeline(events: RunEvent[]) {
  const items: Item[] = [];
  let last: Step | null = null;
  let plan: string[] = [];
  let usage: Usage | null = null;
  const gates: Gate[] = [];
  const byApproval = new Map<string, Gate>();
  for (const ev of events) {
    const d = ev.data || {};
    switch (ev.kind) {
      case "run_started":
        items.push({ kind: "start", key: "e" + ev.id, ts: ev.ts, data: d });
        break;
      case "usage":
        usage = d as Usage;
        break;
      case "message":
        if (d.text) items.push({ kind: "message", key: "e" + ev.id, ts: ev.ts, text: String(d.text) });
        break;
      case "tool_call": {
        last = { kind: "step", key: "e" + ev.id, tool: d.tool, args: d.args || {}, ts: ev.ts };
        items.push(last);
        break;
      }
      case "plan":
        plan = Array.isArray(d.steps) ? d.steps.map(String) : [];
        if (last) last.plan = plan;
        break;
      case "tool_result":
        if (last) last.result = { ok: !!d.ok, output: String(d.output ?? "") };
        break;
      case "refused":
        if (last) last.refused = String(d.reason || "Refused by a guardrail");
        break;
      case "auto_approved":
        if (last) last.auto = String(d.reason || "");
        break;
      case "approval_requested": {
        const g: Gate = { approval_id: d.approval_id, tool: d.tool, target: d.target, preview: d.preview || "", reason: d.reason || "", confidence: d.confidence, protected: d.protected, ts: ev.ts };
        gates.push(g);
        byApproval.set(g.approval_id, g);
        if (last) last.gate = g;
        break;
      }
      case "approval_decided": {
        const g = byApproval.get(d.approval_id);
        if (g) g.decided = { approved: !!d.approved, note: d.note || "" };
        break;
      }
      case "run_finished":
        items.push({ kind: "finished", key: "e" + ev.id, ts: ev.ts, data: d });
        break;
      default:
        break;
    }
  }
  const pending = gates.filter((g) => !g.decided);
  return { items, plan, usage, gates, pending };
}

export function describeStep(tool: string, a: Record<string, any>): [string, string] {
  switch (tool) {
    case "search_code":
      return ["Searched the code", `"${a.query || ""}"`];
    case "read_file":
      return ["Read file", (a.path || "") + (a.start_line ? `:${a.start_line}${a.end_line ? "-" + a.end_line : ""}` : "")];
    case "list_files":
      return ["Listed files", a.path || "."];
    case "replace_in_file":
      return ["Edit", a.path || ""];
    case "write_file":
      return ["Write file", a.path || ""];
    case "run_tests":
      return ["Ran tests", a.command || "default command"];
    case "git_diff":
      return ["Checked the diff so far", ""];
    case "update_plan":
      return ["Made a plan", ""];
    case "finish":
      return ["Finished", ""];
    default:
      return [tool, ""];
  }
}

/** A one-line summary of a tool result for the timeline. */
export function resultLine(step: Step): string {
  const out = step.result?.output || "";
  if (step.tool === "run_tests") {
    const m = out.match(/(\d+ (?:failed|passed|error)[^\n]*?in [\d.]+s)/) || out.match(/^(?:PASSED|FAILED|TIMEOUT)[^\n]*/m);
    if (m) return m[1] || m[0];
  }
  if (step.tool === "search_code") {
    const n = (out.match(/^\S+:\d+-\d+/gm) || out.match(/^#+\s|^[\w./-]+\.\w+/gm) || []).length;
    if (n) return `${n} result${n === 1 ? "" : "s"}`;
  }
  if (step.tool === "read_file") {
    const m = out.match(/\[showing lines (\d+)-(\d+) of (\d+)\]/);
    if (m) return `lines ${m[1]}–${m[2]} of ${m[3]}`;
  }
  const first = out.split("\n").find((l) => l.trim()) || "";
  return first.length > 120 ? first.slice(0, 117) + "…" : first;
}
