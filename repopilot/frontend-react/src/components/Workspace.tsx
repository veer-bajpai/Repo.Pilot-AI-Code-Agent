import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Ban, Check, Copy, Download, FileText, GitPullRequest, Play, RotateCcw, ShieldCheck, Square, Trash2, X } from "lucide-react";
import { api, ApiError, errText } from "../api";
import { buildTimeline, describeStep, resultLine, useRunEvents, type Gate, type Step } from "../run";
import { useApp, useApprovalAlert } from "../store";
import { TERMINAL, type DiffFile, type Run, type Session } from "../types";
import { clock, copyText, download, duration, fmtCost, fmtInt, isTyping, pad2, splitTask, STATUS_LABEL, STATUS_TONE, testsLabel, timeAgo } from "../util";
import { DiffToggle, DiffView, parseDiff, useDiffMode } from "./Diff";
import { Modal } from "./Shell";
import { FileViewer } from "./Repos";

/* ================================================================== page */
export function Workspace({ sid, rid }: { sid: string; rid?: string }) {
  const { sessions, go, toast, refreshSessions } = useApp();
  const [detail, setDetail] = useState<Session | null>(null);
  const [missing, setMissing] = useState(false);
  const [composing, setComposing] = useState(!rid);
  const [prefill, setPrefill] = useState<string | null>(null);
  const [viewFile, setViewFile] = useState<string | null>(null);
  const session = sessions.find((s) => s.id === sid) || detail;
  const stream = useRunEvents(rid);

  const loadDetail = useCallback(async () => {
    try {
      const d = await api<Session>(`/api/sessions/${sid}`);
      setDetail(d);
      setMissing(false);
      return d;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setMissing(true);
      return null;
    }
  }, [sid]);

  useEffect(() => {
    setDetail(null);
    loadDetail().then((d) => {
      if (!d || rid) return;
      const active = (d.runs || []).find((r) => !TERMINAL.has(r.status));
      if (active) go({ name: "repo", sid, rid: active.id });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sid]);

  useEffect(() => {
    setComposing(!rid);
  }, [rid]);

  // keep the session status fresh while it clones
  useEffect(() => {
    if (session?.status === "cloning") {
      const t = setTimeout(() => loadDetail(), 1600);
      return () => clearTimeout(t);
    }
  }, [session?.status, loadDetail, sessions]);

  if (missing)
    return (
      <div className="page narrow">
        <p className="kicker">Not found</p>
        <h1>This repository isn't here anymore.</h1>
        <p className="lede">It may have been removed, or cleaned up after 24 hours. Add it again from the Review page.</p>
        <button className="btn btn-ink" onClick={() => go({ name: "home" })}>
          Back to start
        </button>
      </div>
    );
  if (!session) return <div className="page narrow"><p className="muted">Loading…</p></div>;

  const runs = detail?.runs || [];
  const remove = async () => {
    if (!confirm(`Remove ${session.name} and its run history?`)) return;
    try {
      await api(`/api/sessions/${sid}`, { method: "DELETE" });
      await refreshSessions();
      toast(`Removed ${session.name}`, "ok");
      go({ name: "home" });
    } catch (e) {
      toast(errText(e), "bad");
    }
  };

  return (
    <div className="page review">
      <main className="review-main" id="main" tabIndex={-1}>
        {rid ? (
          <RunView
            key={rid}
            session={session}
            rid={rid}
            stream={stream}
            onNewRun={(task) => {
              setPrefill(task ?? "");
              setComposing(true);
              go({ name: "repo", sid });
            }}
            onFinished={loadDetail}
            onOpenFile={setViewFile}
          />
        ) : (
          <>
            <SessionHeader session={session} onRemove={remove} />
            {composing && (
              <Composer
                session={session}
                prefill={prefill}
                onStarted={(run) => {
                  setPrefill(null);
                  loadDetail();
                  go({ name: "repo", sid, rid: run.id });
                }}
              />
            )}
            <PastRuns runs={runs} sid={sid} />
          </>
        )}
      </main>
      <Aside session={session} rid={rid} runs={runs} stream={stream} onOpenFile={setViewFile} />
      {viewFile && <FileViewer sid={sid} path={viewFile} onClose={() => setViewFile(null)} />}
    </div>
  );
}

function SessionHeader({ session, onRemove }: { session: Session; onRemove: () => void }) {
  const { config } = useApp();
  const a = session.analysis || {};
  const testsOn = !config.public_mode || session.kind === "demo";
  return (
    <header className="run-head">
      <p className="kicker">
        {session.name} · {session.kind === "demo" ? "built-in demo" : session.kind === "local" ? "local folder" : a.host || "repository"}
      </p>
      <h1>{session.status === "cloning" ? "Cloning the repository…" : session.status === "error" ? "This repository couldn't be loaded." : "What should the agent do?"}</h1>
      {session.status === "error" && <p className="form-error">{session.error}</p>}
      {session.status === "ready" && (
        <div className="meta-row">
          <span>{a.files ?? "?"} files</span>
          {(a.languages || []).length > 0 && <span>{(a.languages || []).map((l) => l.language).join(", ")}</span>}
          <span>{!testsOn ? "Tests disabled on this server" : a.test_command ? `Tests: ${a.test_command}` : "No test command detected"}</span>
          {a.default_branch && <span>Branch {a.default_branch}</span>}
          <button type="button" className="link danger" onClick={onRemove}>
            <Trash2 size={13} /> Remove
          </button>
        </div>
      )}
    </header>
  );
}

/* ================================================================== composer */
const SUGGESTIONS = [
  "Find why the test suite fails and fix it. Keep the change as small as possible.",
  "Add input validation and a clear error message where invalid values are accepted silently.",
  "Find an off-by-one or boundary bug in the main module, fix it, and add a test for it.",
];

function Composer({ session, prefill, onStarted }: { session: Session; prefill: string | null; onStarted: (r: Run) => void }) {
  const { config, ai, toast } = useApp();
  const isDemo = session.kind === "demo";
  const demo = config.demos.find((d) => d.id === session.analysis?.demo_id);
  const [task, setTask] = useState(() => prefill ?? sessionStorage.getItem("rp-task-" + session.id) ?? demo?.task ?? "");
  const [mode, setMode] = useState<"ask" | "auto">("ask");
  const [engine, setEngine] = useState<"simulated" | "live">("simulated");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const live = !isDemo || engine === "live";
  const blocked = live && ai.checked && !ai.available;
  useEffect(() => {
    if (prefill != null) setTask(prefill || task);
    area.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);
  useEffect(() => {
    if (!ai.available) setEngine("simulated");
  }, [ai.available]);

  async function start() {
    setError("");
    if (task.trim().length < 5) {
      setError("Describe the task in a sentence or two.");
      return;
    }
    setBusy(true);
    try {
      const run = await api<Run>(`/api/sessions/${session.id}/runs`, { method: "POST", body: { task: task.trim(), approval_mode: mode, mode: isDemo ? engine : "live" } });
      sessionStorage.removeItem("rp-task-" + session.id);
      onStarted(run);
    } catch (e) {
      setError(errText(e));
      if (e instanceof ApiError && e.status === 409) toast("A run is already active for this repository.", "bad");
    } finally {
      setBusy(false);
    }
  }

  const disabled = busy || session.status !== "ready" || blocked;
  return (
    <section className="composer card" aria-labelledby="composer-label">
      <label id="composer-label" htmlFor="task" className="composer-label">
        Task
      </label>
      <textarea
        id="task"
        ref={area}
        rows={3}
        maxLength={4000}
        value={task}
        onChange={(e) => setTask(e.target.value)}
        placeholder="Describe a bug to fix or a small change to make. Mention the symptom and how you'd know it's fixed."
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !disabled) {
            e.preventDefault();
            start();
          }
        }}
      />
      {!isDemo && !task && (
        <div className="suggestions">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" className="chip chip-btn" onClick={() => setTask(s)}>
              {s.split(".")[0]}
            </button>
          ))}
        </div>
      )}
      <div className="composer-row">
        <div className="seg-field">
          <span className="seg-label">Approvals</span>
          <div className="seg" role="radiogroup" aria-label="Approvals">
            <button type="button" role="radio" aria-checked={mode === "ask"} className={mode === "ask" ? "on" : ""} onClick={() => setMode("ask")}>
              Ask me every time
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={mode === "auto"}
              className={mode === "auto" ? "on" : ""}
              onClick={() => setMode("auto")}
              title={`Edits the model rates ≥ ${config.limits.auto_confidence_threshold} go through; protected files and unsure edits still ask.`}
            >
              Auto-approve confident edits
            </button>
          </div>
        </div>
        {isDemo && (
          <div className="seg-field">
            <span className="seg-label">Engine</span>
            <div className="seg" role="radiogroup" aria-label="Engine">
              <button type="button" role="radio" aria-checked={engine === "simulated"} className={engine === "simulated" ? "on" : ""} onClick={() => setEngine("simulated")}>
                Scripted (no AI)
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={engine === "live"}
                className={engine === "live" ? "on" : ""}
                disabled={!ai.available}
                onClick={() => setEngine("live")}
                title={ai.available ? "" : ai.reason}
              >
                Live Gemini
              </button>
            </div>
          </div>
        )}
        <button type="button" className="btn btn-ink run-btn" disabled={disabled} onClick={start}>
          <Play size={15} /> {busy ? "Starting…" : "Run agent"}
          <kbd>⌘↵</kbd>
        </button>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {blocked && <p className="form-error">{ai.reason || "Live AI is unavailable, so only the built-in demos can run right now."}</p>}
      <p className="hint">
        {live
          ? "Live runs send your task and the code the agent reads to Google's Gemini API. Don't load code you aren't allowed to share."
          : "Scripted demo: no model is called; token and cost figures are estimates."}
      </p>
    </section>
  );
}

function PastRuns({ runs, sid }: { runs: Run[]; sid: string }) {
  if (!runs.length) return null;
  return (
    <section className="past">
      <h2 className="section-title">Earlier runs</h2>
      <ul className="run-list">
        {runs.map((r) => (
          <li key={r.id}>
            <a href={`#/r/${sid}/run/${r.id}`}>
              <span className="run-task">{splitTask(r.task)[0]}</span>
              <span className={"chip tone-" + STATUS_TONE[r.status]}>{STATUS_LABEL[r.status] || r.status}</span>
              <span className="muted small">{timeAgo(r.created_at)}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ================================================================== run view */
type Stream = ReturnType<typeof useRunEvents>;

function RunView({ session, rid, stream, onNewRun, onFinished, onOpenFile }: { session: Session; rid: string; stream: Stream; onNewRun: (task?: string) => void; onFinished: () => void; onOpenFile: (p: string) => void }) {
  const { config, toast } = useApp();
  const { events, run, error, poke } = stream;
  const tl = useMemo(() => buildTimeline(events), [events]);
  const [diffMode, setDiffMode] = useDiffMode();
  const noteRef = useRef<HTMLInputElement>(null);
  const finishedOnce = useRef(false);
  const active = run && !TERMINAL.has(run.status);
  const firstPending = tl.pending[0];
  useApprovalAlert(tl.pending.length, firstPending ? `${firstPending.tool === "run_tests" ? "Run" : "Edit"} ${firstPending.target || ""}` : "");

  useEffect(() => {
    if (run && TERMINAL.has(run.status) && !finishedOnce.current) {
      finishedOnce.current = true;
      onFinished();
    }
  }, [run, onFinished]);

  const decide = useCallback(
    async (g: Gate, approved: boolean, note: string) => {
      try {
        await api(`/api/approvals/${g.approval_id}`, { method: "POST", body: { approved, note } });
        poke();
      } catch (e) {
        toast(errText(e), "bad");
        poke();
      }
    },
    [poke, toast],
  );

  // keyboard: A approve, R reject, N note
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!firstPending || isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (document.querySelector('[aria-modal="true"]')) return; // a dialog or the palette is open
      const k = e.key.toLowerCase();
      if (k === "a") {
        e.preventDefault();
        decide(firstPending, true, noteRef.current?.value || "");
      } else if (k === "r") {
        e.preventDefault();
        decide(firstPending, false, noteRef.current?.value || "");
      } else if (k === "n") {
        e.preventDefault();
        noteRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [firstPending, decide]);

  const cancel = async () => {
    try {
      await api(`/api/runs/${rid}/cancel`, { method: "POST" });
      toast("Cancelling…");
      poke();
    } catch (e) {
      toast(errText(e), "bad");
    }
  };

  if (error && !run)
    return (
      <div>
        <p className="kicker">Run not found</p>
        <h1>{error}</h1>
        <button className="btn btn-ink" onClick={() => onNewRun()}>
          Start a new run
        </button>
      </div>
    );
  if (!run) return <p className="muted">Loading the run…</p>;

  const [headline, rest] = splitTask(run.task);
  const start = tl.items.find((i) => i.kind === "start");
  const testsOn = start && start.kind === "start" ? start.data.tests_enabled : undefined;
  let n = 0;

  return (
    <>
      <header className="run-head">
        <p className="kicker">
          {session.name} · run {rid.slice(0, 6)} · <span className={"tone-text-" + STATUS_TONE[run.status]}>{run.status === "awaiting_approval" ? "awaiting your review" : (STATUS_LABEL[run.status] || run.status).toLowerCase()}</span>
        </p>
        <h1>{headline}</h1>
        {rest && <p className="lede">{rest}</p>}
        <div className="meta-row">
          <span>{run.llm_kind === "simulated" ? "Scripted demo (no model called)" : run.model || config.model}</span>
          <span>{run.approval_mode === "auto" ? "Auto-approve confident edits" : "Ask every time"}</span>
          {testsOn === false && <span className="tone-text-warn">Tests disabled for this repository</span>}
          <span>
            {clock(run.created_at)} · {duration(run.created_at, run.finished_at)}
          </span>
          <span className="meta-actions">
            {active ? (
              <button type="button" className="btn btn-quiet btn-sm" onClick={cancel}>
                <Square size={13} /> Cancel run
              </button>
            ) : (
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => onNewRun()}>
                New run
              </button>
            )}
          </span>
        </div>
      </header>

      {tl.pending.length > 0 && (
        <div className="notice" role="status">
          <ShieldCheck size={16} />
          <span>
            The agent is waiting for your decision below.<span className="kbd-only"> Press <kbd>A</kbd> to approve or <kbd>R</kbd> to reject.</span>
          </span>
        </div>
      )}
      {error && <div className="notice tone-bad">{error}</div>}

      <ol className="timeline" aria-label="What the agent did">
        {tl.items.map((it) => {
          if (it.kind === "start") return null;
          if (it.kind === "message")
            return (
              <li key={it.key} className="tl-msg">
                <blockquote>{it.text}</blockquote>
              </li>
            );
          if (it.kind === "finished") return null;
          if (it.tool === "finish") return null;
          n += 1;
          return <StepRow key={it.key} step={it} n={n} diffMode={diffMode} setDiffMode={setDiffMode} onDecide={decide} noteRef={firstPending && it.gate === firstPending ? noteRef : undefined} onOpenFile={onOpenFile} />;
        })}
        {active && !firstPending && (
          <li className="tl-working" aria-live="polite">
            <span className="pulse" aria-hidden="true" /> {run.status === "running" ? "Working…" : ""}
          </li>
        )}
      </ol>

      {run && TERMINAL.has(run.status) && <ResultCard run={run} session={session} plan={tl.plan} steps={tl.items.filter((i): i is Step => i.kind === "step")} diffMode={diffMode} setDiffMode={setDiffMode} onRunAgain={() => onNewRun(run.task)} />}
    </>
  );
}

function StepRow({
  step,
  n,
  diffMode,
  setDiffMode,
  onDecide,
  noteRef,
  onOpenFile,
}: {
  step: Step;
  n: number;
  diffMode: "unified" | "split";
  setDiffMode: (m: "unified" | "split") => void;
  onDecide: (g: Gate, ok: boolean, note: string) => void;
  noteRef?: React.RefObject<HTMLInputElement | null>;
  onOpenFile: (p: string) => void;
}) {
  const [title, code] = describeStep(step.tool, step.args);
  const [open, setOpen] = useState(false);
  const isEdit = step.tool === "replace_in_file" || step.tool === "write_file";
  const bad = step.refused || (step.result && !step.result.ok);
  const path = typeof step.args.path === "string" ? step.args.path : "";
  return (
    <li className={"tl-step" + (bad ? " is-bad" : "") + (step.gate && !step.gate.decided ? " is-waiting" : "")}>
      <span className="tl-num">{pad2(n)}</span>
      <div className="tl-body">
        <div className="tl-title">
          <b>{title}</b>
          {code &&
            (path && step.tool === "read_file" ? (
              <button type="button" className="code-chip as-link" onClick={() => onOpenFile(path)}>
                {code}
              </button>
            ) : (
              <code className="code-chip">{code}</code>
            ))}
          {step.auto && <span className="chip tone-ok">auto-approved</span>}
          <span className="tl-time">{clock(step.ts)}</span>
        </div>
        {step.plan && (
          <ol className="tl-plan">
            {step.plan.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ol>
        )}
        {isEdit && step.args.reason && !step.gate && <p className="tl-sub">{String(step.args.reason)}</p>}
        {step.refused && (
          <p className="tl-sub tone-text-bad">
            <Ban size={13} /> Refused by a guardrail: {step.refused}
          </p>
        )}
        {step.result && step.tool !== "update_plan" && (
          <p className={"tl-sub" + (step.result.ok ? "" : " tone-text-bad")}>
            {resultLine(step)}
            {step.result.output && (
              <button type="button" className="link small" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
                {open ? "Hide output" : "Show output"}
              </button>
            )}
          </p>
        )}
        {open && step.result && <pre className="code-out">{step.result.output}</pre>}
        {step.gate && <GateCard gate={step.gate} diffMode={diffMode} setDiffMode={setDiffMode} onDecide={onDecide} noteRef={noteRef} />}
      </div>
    </li>
  );
}

function GateCard({ gate, diffMode, setDiffMode, onDecide, noteRef }: { gate: Gate; diffMode: "unified" | "split"; setDiffMode: (m: "unified" | "split") => void; onDecide: (g: Gate, ok: boolean, note: string) => void; noteRef?: React.RefObject<HTMLInputElement | null> }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const isTest = gate.tool === "run_tests";
  const files = useMemo(() => (isTest ? [] : parseDiff(gate.preview)), [gate.preview, isTest]);
  const d = gate.decided;
  const go = async (ok: boolean) => {
    setBusy(true);
    await onDecide(gate, ok, note);
    setBusy(false);
  };
  return (
    <section className={"gate card" + (d ? " decided" : "")} aria-label="Approval gate">
      <header className="gate-head">
        <div>
          <h3>{isTest ? `Run the tests` : `Proposed change to ${gate.target || "a file"}`}</h3>
          <p>
            {gate.reason}
            {gate.confidence != null && <> · confidence {gate.confidence.toFixed(2)}</>}
          </p>
          <div className="gate-tags">
            {gate.protected && (
              <span className="chip tone-warn">
                <AlertTriangle size={12} /> protected file
              </span>
            )}
            {files.map((f) => (
              <span key={f.path} className="chip">
                <span className="add-n">+{f.added}</span> <span className="del-n">−{f.removed}</span>
              </span>
            ))}
          </div>
        </div>
        {!d ? <span className="stamp">Needs review</span> : <span className={"stamp " + (d.approved ? "ok" : "bad")}>{d.approved ? "Approved" : d.note === "timed out" ? "Timed out" : "Rejected"}</span>}
      </header>
      {isTest ? (
        <pre className="code-out cmd">{gate.preview}</pre>
      ) : (
        <>
          <div className="gate-diff-bar">
            <DiffToggle mode={diffMode} onChange={setDiffMode} />
          </div>
          <DiffView text={gate.preview} mode={diffMode} showFileHeaders={false} />
        </>
      )}
      {!d ? (
        <div className="gate-actions">
          <button type="button" className="btn btn-ink" disabled={busy} onClick={() => go(true)}>
            <Check size={15} /> {isTest ? "Approve and run" : "Approve change"}
          </button>
          <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => go(false)}>
            <X size={15} /> Reject
          </button>
          <input ref={noteRef} className="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note to the agent (N)" maxLength={500} aria-label="Note to the agent" />
          <span className="kbd-hint kbd-only">
            <kbd>A</kbd> approve · <kbd>R</kbd> reject
          </span>
        </div>
      ) : (
        d.note && <p className="gate-note">Your note: “{d.note}”</p>
      )}
    </section>
  );
}

/* ================================================================== result */
function ResultCard({ run, session, plan, steps, diffMode, setDiffMode, onRunAgain }: { run: Run; session: Session; plan: string[]; steps: Step[]; diffMode: "unified" | "split"; setDiffMode: (m: "unified" | "split") => void; onRunAgain: () => void }) {
  const { toast } = useApp();
  const [diff, setDiff] = useState<{ diff: string; files: DiffFile[] } | null>(null);
  const [pr, setPr] = useState(false);
  const [prUrl, setPrUrl] = useState<string | null>(null);
  useEffect(() => {
    api<{ diff: string; files: DiffFile[] }>(`/api/runs/${run.id}/diff`).then(setDiff).catch(() => setDiff({ diff: "", files: [] }));
  }, [run.id, run.status]);
  const headline = { completed: "Run complete", failed: "Run failed", cancelled: "Run cancelled", budget_exceeded: "Stopped at a budget limit", interrupted: "Run interrupted" }[run.status as string] || "Run finished";
  const [tl, tone] = testsLabel(run);
  const canPR = session.kind === "repo" && session.analysis?.host === "github.com";

  const patch = async () => {
    try {
      const res = await api<Response>(`/api/runs/${run.id}/patch`, { raw: true });
      download(`repopilot-${run.id}.patch`, await res.text(), "text/x-diff");
    } catch (e) {
      toast(errText(e), "bad");
    }
  };
  const report = () => {
    const lines = [
      `# RepoPilot run ${run.id}`,
      "",
      `- **Repository:** ${session.name}`,
      `- **Status:** ${STATUS_LABEL[run.status] || run.status}`,
      `- **Tests:** ${tl}`,
      `- **Engine:** ${run.llm_kind === "simulated" ? "scripted demo" : run.model}`,
      `- **Changes:** ${run.files_changed} file(s), ${run.lines_changed} line(s)`,
      `- **Estimated cost:** ${fmtCost(run.cost_usd)} (${fmtInt(run.tokens_in)} tokens in, ${fmtInt(run.tokens_out)} out)`,
      `- **When:** ${new Date(run.created_at * 1000).toISOString()}`,
      "",
      "## Task",
      "",
      run.task,
      "",
      ...(plan.length ? ["## Plan", "", ...plan.map((p, i) => `${i + 1}. ${p}`), ""] : []),
      "## Steps",
      "",
      ...steps
        .filter((s) => s.tool !== "finish")
        .map((s) => {
          const [t, c] = describeStep(s.tool, s.args);
          const g = s.gate?.decided ? ` — ${s.gate.decided.approved ? "approved" : "rejected"}${s.gate.decided.note ? ` ("${s.gate.decided.note}")` : ""}` : "";
          return `- ${t}${c ? ` \`${c}\`` : ""}${s.refused ? " — refused by guardrail" : ""}${g}`;
        }),
      "",
      ...(run.summary ? ["## Summary", "", run.summary, ""] : []),
      ...(run.error ? ["## Error", "", run.error, ""] : []),
      ...(diff?.diff ? ["## Diff", "", "```diff", diff.diff.trimEnd(), "```", ""] : []),
    ];
    download(`repopilot-${run.id}.md`, lines.join("\n"), "text/markdown");
  };

  return (
    <section className={"result card tone-border-" + (run.status === "completed" ? (run.tests_passed === 0 ? "warn" : "ok") : "bad")} aria-label="Result">
      <header className="result-head">
        <h2>{headline}</h2>
        <div className="chips">
          <span className={"chip tone-" + STATUS_TONE[run.status]}>{STATUS_LABEL[run.status]}</span>
          <span className={"chip tone-" + tone}>{tl}</span>
          <span className="chip">
            {run.files_changed} file{run.files_changed === 1 ? "" : "s"}, {run.lines_changed} line{run.lines_changed === 1 ? "" : "s"}
          </span>
          <span className="chip">{run.llm_kind === "simulated" ? "Scripted: figures are estimates" : `Est. ${fmtCost(run.cost_usd)}`}</span>
        </div>
      </header>
      {run.summary && <p className="summary">{run.summary}</p>}
      {run.error && <p className="form-error">{run.error}</p>}
      {diff && diff.files.length > 0 ? (
        <>
          <div className="result-diff-bar">
            <span className="muted small">
              {diff.files.length} file{diff.files.length === 1 ? "" : "s"} changed
            </span>
            <DiffToggle mode={diffMode} onChange={setDiffMode} />
          </div>
          <DiffView text={diff.diff} mode={diffMode} />
          <div className="result-actions">
            <button type="button" className="btn btn-ink" onClick={patch}>
              <Download size={15} /> Download patch
            </button>
            <button type="button" className="btn btn-quiet" onClick={async () => toast((await copyText(diff.diff)) ? "Diff copied." : "Copy failed. Use Download patch.", "ok")}>
              <Copy size={15} /> Copy diff
            </button>
            <button type="button" className="btn btn-quiet" onClick={report}>
              <FileText size={15} /> Export report
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setPr(true)}>
              <GitPullRequest size={15} /> {canPR ? "Branch / pull request" : "Create branch"}
            </button>
            <button type="button" className="btn btn-quiet" onClick={onRunAgain}>
              <RotateCcw size={15} /> Run again
            </button>
          </div>
          {prUrl && (
            <p className="form-info">
              Pull request opened:{" "}
              <a href={prUrl} target="_blank" rel="noopener noreferrer">
                {prUrl}
              </a>
            </p>
          )}
        </>
      ) : (
        <div className="result-actions">
          {run.status === "completed" && <p className="muted">The agent made no file changes.</p>}
          <button type="button" className="btn btn-quiet" onClick={report}>
            <FileText size={15} /> Export report
          </button>
          <button type="button" className="btn btn-quiet" onClick={onRunAgain}>
            <RotateCcw size={15} /> Run again
          </button>
        </div>
      )}
      {pr && <PrDialog run={run} canPush={canPR} onClose={() => setPr(false)} onDone={setPrUrl} />}
    </section>
  );
}

function PrDialog({ run, canPush, onClose, onDone }: { run: Run; canPush: boolean; onClose: () => void; onDone: (url: string) => void }) {
  const { toast } = useApp();
  const [token, setToken] = useState("");
  const [title, setTitle] = useState(run.task.split("\n")[0].slice(0, 100));
  const [body, setBody] = useState(run.summary || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (push: boolean) => {
    setError("");
    if (push && !token.trim()) {
      setError("Enter a GitHub token with write access to this repository.");
      return;
    }
    setBusy(true);
    try {
      const out = await api<{ branch: string; pr_url?: string; pushed: boolean; commit?: string }>(`/api/runs/${run.id}/pr`, {
        method: "POST",
        body: { push, title, body },
        headers: push ? { "X-GitHub-Token": token.trim() } : {},
      });
      setToken("");
      if (out.pr_url) onDone(out.pr_url);
      toast(push ? (out.pr_url ? "Pull request opened." : "Branch pushed.") : `Branch ${out.branch} created on the server.`, "ok");
      onClose();
    } catch (e) {
      setError(errText(e));
    } finally {
      setToken("");
      setBusy(false);
    }
  };
  return (
    <Modal title={canPush ? "Push a branch and open a pull request" : "Create a branch"} onClose={onClose}>
      <div className="form">
        <label className="field">
          <span>Title</span>
          <input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="field">
          <span>Description</span>
          <textarea rows={4} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        {canPush && (
          <label className="field">
            <span>GitHub token</span>
            <input type="password" autoComplete="off" spellCheck={false} placeholder="ghp_… or github_pat_…" value={token} onChange={(e) => setToken(e.target.value)} />
            <small className="hint">Needs write access to the repository. Used for this one request and never stored. No write access? Download the patch instead.</small>
          </label>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            Cancel
          </button>
          {!canPush && (
            <button type="button" className="btn btn-ink" disabled={busy} onClick={() => submit(false)}>
              Create branch
            </button>
          )}
          {canPush && (
            <button type="button" className="btn btn-ink" disabled={busy} onClick={() => submit(true)}>
              <GitPullRequest size={15} /> {busy ? "Pushing…" : "Push and open PR"}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

/* ================================================================== aside */
function Aside({ session, rid, runs, stream, onOpenFile }: { session: Session; rid?: string; runs: Run[]; stream: Stream; onOpenFile: (p: string) => void }) {
  const { config, sessions, go } = useApp();
  const { events, run } = stream;
  const tl = useMemo(() => buildTimeline(events), [events]);
  const L = config.limits;
  const u = tl.usage || (run ? { steps: run.steps, cost_usd: run.cost_usd, files_changed: run.files_changed, lines_changed: run.lines_changed, tokens_in: run.tokens_in, tokens_out: run.tokens_out } : null);
  const done = run?.status === "completed";
  const touched = Array.from(new Set(tl.items.flatMap((i) => (i.kind === "step" && (i.tool === "replace_in_file" || i.tool === "write_file") && i.result?.ok && i.args.path ? [String(i.args.path)] : []))));
  const read = Array.from(new Set(tl.items.flatMap((i) => (i.kind === "step" && i.tool === "read_file" && i.args.path ? [String(i.args.path)] : []))));
  return (
    <aside className="review-aside" aria-label="Run details">
      {rid && (
        <div className="aside-block">
          <h4>The plan</h4>
          {tl.plan.length ? (
            <ol className={"plan-list" + (done ? " all-done" : "")}>
              {tl.plan.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ol>
          ) : (
            <p className="muted small">The agent hasn't written a plan yet.</p>
          )}
        </div>
      )}
      {rid && u && (
        <div className="aside-block">
          <h4>Budget used</h4>
          <Meter label="Steps" v={u.steps} max={L.max_steps} text={`${u.steps} / ${L.max_steps}`} />
          <Meter label="Est. cost" v={u.cost_usd} max={L.max_cost_usd} text={`${fmtCost(u.cost_usd)} / ${fmtCost(L.max_cost_usd)}`} />
          <Meter label="Files" v={u.files_changed} max={L.max_files_changed} text={`${u.files_changed} / ${L.max_files_changed}`} />
          <Meter label="Lines" v={u.lines_changed} max={L.max_changed_lines} text={`${u.lines_changed} / ${L.max_changed_lines}`} />
          <div className="kv">
            <span>Tokens</span>
            <b>
              {fmtInt(u.tokens_in)} in · {fmtInt(u.tokens_out)} out
            </b>
          </div>
        </div>
      )}
      {rid && (touched.length > 0 || read.length > 0) && (
        <div className="aside-block">
          <h4>Files</h4>
          <ul className="file-links">
            {touched.map((p) => (
              <li key={"t" + p}>
                <button type="button" className="link mono" onClick={() => onOpenFile(p)}>
                  {p}
                </button>
                <span className="chip tone-warn">edited</span>
              </li>
            ))}
            {read
              .filter((p) => !touched.includes(p))
              .map((p) => (
                <li key={"r" + p}>
                  <button type="button" className="link mono" onClick={() => onOpenFile(p)}>
                    {p}
                  </button>
                  <span className="chip">read</span>
                </li>
              ))}
          </ul>
        </div>
      )}
      {!rid && session.status === "ready" && (
        <div className="aside-block">
          <h4>This repository</h4>
          <div className="kv">
            <span>Files</span>
            <b>{session.analysis?.files ?? "?"}</b>
          </div>
          {(session.analysis?.languages || []).map((l) => (
            <div className="kv" key={l.language}>
              <span>{l.language}</span>
              <b>{l.files} files</b>
            </div>
          ))}
          <div className="kv">
            <span>Runs</span>
            <b>{runs.length}</b>
          </div>
          <button type="button" className="link small" onClick={() => go({ name: "repos", sid: session.id })}>
            Browse and search the code →
          </button>
        </div>
      )}
      <div className="aside-block">
        <h4>Repositories</h4>
        <ul className="repo-mini">
          {sessions.map((s) => (
            <li key={s.id}>
              <a href={`#/r/${s.id}`} aria-current={s.id === session.id ? "page" : undefined}>
                <span className={"dot tone-" + (s.status === "ready" ? "ok" : s.status === "cloning" ? "warn" : "bad")} aria-hidden="true" />
                {s.name}
              </a>
            </li>
          ))}
        </ul>
        <a className="link small" href="#/">
          + Add a repository
        </a>
      </div>
    </aside>
  );
}

function Meter({ label, v, max, text }: { label: string; v: number; max: number; text: string }) {
  const pct = Math.min(100, Math.round(((v || 0) / (max || 1)) * 100));
  return (
    <div className="meter">
      <div className="kv">
        <span>{label}</span>
        <b>{text}</b>
      </div>
      <div className={"bar" + (pct >= 85 ? " hot" : "")} role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <i style={{ width: Math.max(2, pct) + "%" }} />
      </div>
    </div>
  );
}
