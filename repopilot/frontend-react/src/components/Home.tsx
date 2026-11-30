import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, FlaskConical, GitBranch, ShieldCheck } from "lucide-react";
import { api, errText } from "../api";
import { useApp } from "../store";
import type { Session, Stats } from "../types";
import { fmtCost, looksLikeSecret } from "../util";

export function useAddSession() {
  const { refreshSessions, go, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function add(body: { demo: string } | { repo_url: string }, task?: string) {
    setError("");
    if ("repo_url" in body && looksLikeSecret(body.repo_url)) {
      setError("That looks like an API key or token. Paste a repository link instead. Nothing was sent.");
      return null;
    }
    setBusy(true);
    try {
      const s = await api<Session>("/api/sessions", { method: "POST", body });
      await refreshSessions();
      if (task) sessionStorage.setItem("rp-task-" + s.id, task);
      go({ name: "repo", sid: s.id });
      if (s.status === "cloning") toast(`Cloning ${s.name}…`);
      return s;
    } catch (e) {
      setError(errText(e));
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { add, busy, error, setError };
}

export function AddRepoForm({ compact }: { compact?: boolean }) {
  const { config } = useApp();
  const { add, busy, error } = useAddSession();
  const [url, setUrl] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    if (await add({ repo_url: url.trim() })) setUrl("");
  };
  return (
    <form className={"add-repo" + (compact ? " compact" : "")} onSubmit={submit} autoComplete="off">
      <label className="sr-only" htmlFor={compact ? "repo-url-c" : "repo-url"}>
        Public GitHub repository link
      </label>
      <div className="input-row">
        <GitBranch size={16} aria-hidden="true" />
        <input
          id={compact ? "repo-url-c" : "repo-url"}
          type="url"
          inputMode="url"
          spellCheck={false}
          placeholder="https://github.com/owner/repo"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          disabled={!config.git_available}
        />
        <button className="btn btn-ink" disabled={busy || !url.trim() || !config.git_available}>
          {busy ? "Loading…" : "Load repository"}
        </button>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!compact && (
        <p className="hint">
          Public repositories on {config.allowed_hosts.join(", ")} only. {config.public_mode ? "On this server, tests only run for the built-in demos; edits to other repositories are shown as unverified." : ""}
        </p>
      )}
    </form>
  );
}

export function DemoList() {
  const { config } = useApp();
  const { add, busy, error } = useAddSession();
  return (
    <>
      <div className="demo-grid">
        {config.demos.map((d, i) => (
          <button key={d.id} type="button" className="demo-card" disabled={busy} onClick={() => add({ demo: d.id }, d.task)}>
            <span className="demo-num">0{i + 1}</span>
            <strong>{d.title}</strong>
            <span>{d.description}</span>
            <span className="demo-go">
              Try it <ArrowRight size={14} />
            </span>
          </button>
        ))}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

export function Home() {
  const { sessions, go, config } = useApp();
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => {
    api<Stats>("/api/stats").then(setStats).catch(() => {});
  }, []);
  return (
    <div className="page home">
      <section className="hero">
        <p className="kicker">An AI developer you stay in control of</p>
        <h1>Let an agent fix the bug. Approve every move.</h1>
        <p className="lede">
          RepoPilot reads your repository, makes a plan, edits files and runs the tests. It stops before every edit and every test run, shows you the exact change, and waits for your
          decision.
        </p>
        <AddRepoForm />
      </section>

      <section className="home-section">
        <div className="section-head">
          <h2>Try a demo</h2>
          <p>Each demo is a small repository with a real bug and failing tests. It runs a scripted fix, so it works even with live AI off.</p>
        </div>
        <DemoList />
      </section>

      {sessions.length > 0 && (
        <section className="home-section">
          <div className="section-head">
            <h2>Your repositories</h2>
          </div>
          <ul className="repo-rows">
            {sessions.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => go({ name: "repo", sid: s.id })}>
                  <span className={"dot tone-" + (s.status === "ready" ? "ok" : s.status === "cloning" ? "warn" : "bad")} aria-hidden="true" />
                  <strong>{s.name}</strong>
                  <span className="muted">
                    {s.status === "ready" ? `${s.analysis?.files ?? "?"} files · ${(s.analysis?.languages || []).map((l) => l.language).join(", ") || "—"}` : s.status === "cloning" ? "Cloning…" : s.error}
                  </span>
                  <ArrowRight size={15} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="home-section principles">
        <div>
          <ShieldCheck size={20} />
          <h3>Nothing changes without you</h3>
          <p>Every edit and test run waits at an approval gate with the exact diff or command. Reject with a note and the agent tries another way.</p>
        </div>
        <div>
          <FlaskConical size={20} />
          <h3>Verified, not claimed</h3>
          <p>The agent reproduces the failure, fixes it and re-runs the tests. You see pass/fail, not just a summary.</p>
        </div>
        <div>
          <GitBranch size={20} />
          <h3>Leave with a patch</h3>
          <p>Download the patch, copy the diff, export a Markdown report, or push a branch and open a pull request.</p>
        </div>
      </section>

      {stats && stats.runs > 0 && (
        <section className="home-section stat-strip" aria-label="Your activity">
          <div>
            <b>{stats.runs}</b>
            <span>runs</span>
          </div>
          <div>
            <b>{stats.completed}</b>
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
      <footer className="page-foot">
        RepoPilot {config.version} · {config.provider} · Live runs send your task and the code the agent reads to Google's Gemini API.
      </footer>
    </div>
  );
}
