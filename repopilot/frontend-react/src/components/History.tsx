import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { useApp } from "../store";
import type { Run, Session, Stats } from "../types";
import { fmtCost, splitTask, STATUS_LABEL, STATUS_TONE, testsLabel, timeAgo } from "../util";

type Row = Run & { repo: string };

export function HistoryPage() {
  const { sessions } = useApp();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [filter, setFilter] = useState<"all" | "completed" | "failed" | "active">("all");
  const [q, setQ] = useState("");
  useEffect(() => {
    let live = true;
    Promise.all(sessions.map((s) => api<Session>(`/api/sessions/${s.id}`).catch(() => null))).then((list) => {
      if (!live) return;
      const all: Row[] = [];
      for (const s of list) if (s) for (const r of s.runs || []) all.push({ ...r, repo: s.name });
      all.sort((a, b) => b.created_at - a.created_at);
      setRows(all);
    });
    api<Stats>("/api/stats").then((s) => live && setStats(s)).catch(() => {});
    return () => {
      live = false;
    };
  }, [sessions]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows || []).filter((r) => {
      if (filter === "completed" && r.status !== "completed") return false;
      if (filter === "failed" && !["failed", "budget_exceeded", "interrupted", "cancelled"].includes(r.status)) return false;
      if (filter === "active" && !["running", "awaiting_approval"].includes(r.status)) return false;
      return !s || (r.task + " " + r.repo).toLowerCase().includes(s);
    });
  }, [rows, filter, q]);

  return (
    <div className="page" id="main">
      <header className="page-head">
        <p className="kicker">History</p>
        <h1>Every run, and what came of it</h1>
      </header>
      {stats && (
        <section className="stat-strip" aria-label="Totals">
          <div>
            <b>{stats.runs}</b>
            <span>runs</span>
          </div>
          <div>
            <b>{stats.runs ? Math.round((stats.completed / stats.runs) * 100) : 0}%</b>
            <span>completed</span>
          </div>
          <div>
            <b>{stats.tests_passed}</b>
            <span>with passing tests</span>
          </div>
          <div>
            <b>{stats.lines_changed}</b>
            <span>lines changed</span>
          </div>
          <div>
            <b>{fmtCost(stats.cost_usd)}</b>
            <span>estimated spend</span>
          </div>
        </section>
      )}
      <div className="toolbar">
        <div className="seg" role="group" aria-label="Filter runs">
          {(["all", "active", "completed", "failed"] as const).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
              {f === "all" ? "All" : f === "active" ? "Active" : f === "completed" ? "Completed" : "Didn't finish"}
            </button>
          ))}
        </div>
        <input className="search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by task or repository" aria-label="Filter by task or repository" />
      </div>
      {rows === null ? (
        <p className="muted">Loading…</p>
      ) : shown.length === 0 ? (
        <p className="muted">{rows.length ? "No runs match." : "No runs yet. Start one from the Review tab."}</p>
      ) : (
        <div className="table-wrap">
          <table className="history-table">
            <thead>
              <tr>
                <th>Task</th>
                <th>Repository</th>
                <th>Status</th>
                <th>Tests</th>
                <th className="num">Changes</th>
                <th className="num">Cost</th>
                <th>When</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const [tl, tone] = testsLabel(r);
                return (
                  <tr key={r.id}>
                    <td>
                      <a href={`#/r/${r.session_id}/run/${r.id}`}>{splitTask(r.task)[0]}</a>
                    </td>
                    <td className="mono small">{r.repo}</td>
                    <td>
                      <span className={"chip tone-" + STATUS_TONE[r.status]}>{STATUS_LABEL[r.status] || r.status}</span>
                    </td>
                    <td>
                      <span className={"tone-text-" + tone}>{tl.replace("Tests ", "")}</span>
                    </td>
                    <td className="num mono">
                      {r.files_changed}f · {r.lines_changed}l
                    </td>
                    <td className="num mono">{r.llm_kind === "simulated" ? "—" : fmtCost(r.cost_usd)}</td>
                    <td className="muted small">{timeAgo(r.created_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint">Repositories and their runs are removed 24 hours after they were added.</p>
    </div>
  );
}
