import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Ban,
  Bot,
  Check,
  ChevronRight,
  Code2,
  ListChecks,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
  Terminal,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import "./styles.css";

function GoogleLogo() {
  return (
    <svg className="oauth-logo" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

function GitHubLogo() {
  return (
    <svg className="oauth-logo" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M12 .3a12 12 0 0 0-3.8 23.38c.6.12.83-.26.83-.57L9 21.07c-3.34.72-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.08-.74.09-.73.09-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.83 2.8 1.3 3.49 1 .1-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.14-.3-.54-1.52.1-3.18 0 0 1-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.28-1.55 3.29-1.23 3.29-1.23.64 1.66.24 2.88.12 3.18a4.65 4.65 0 0 1 1.23 3.22c0 4.61-2.8 5.63-5.48 5.92.42.36.81 1.1.81 2.22l-.01 3.29c0 .31.2.69.82.57A12 12 0 0 0 12 .3"
      />
    </svg>
  );
}

type User = {
  id: string;
  email: string;
  name: string;
  plan: string;
  email_verified: boolean;
};
type Demo = { id: string; title: string; task: string; description?: string };
type Session = {
  id: string;
  name: string;
  kind: string;
  status: string;
  error?: string;
  analysis?: {
    demo_id?: string;
    files?: number;
    languages?: { language: string }[];
  };
};
type Run = {
  id: string;
  status: string;
  summary?: string;
  error?: string;
  cost_usd?: number;
  tests_passed?: number;
  diff?: string;
};
type Event = { id: number; kind: string; data: Record<string, any> };
type ApprovalMode = "ask" | "auto" | "agent";
type Config = {
  demos: Demo[];
  approval_modes?: ApprovalMode[];
  agent_mode_enabled?: boolean;
  auto_verify?: boolean;
  limits?: { max_verify_rounds?: number };
};

const MODE_INFO: {
  id: ApprovalMode;
  label: string;
  hint: string;
  Icon: LucideIcon;
}[] = [
  {
    id: "ask",
    label: "Ask",
    hint: "Every edit and test waits for your approval.",
    Icon: ShieldCheck,
  },
  {
    id: "auto",
    label: "Auto",
    hint: "Confident edits apply automatically; sensitive files still ask.",
    Icon: Zap,
  },
  {
    id: "agent",
    label: "Agent",
    hint: "Fully autonomous — edits, runs tests and fixes errors on its own.",
    Icon: Bot,
  },
];

const TERMINAL_STATUSES = [
  "completed",
  "failed",
  "cancelled",
  "budget_exceeded",
  "interrupted",
];

async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...options,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const data =
    response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.detail || "Something went wrong");
  return data as T;
}

function Logo() {
  return (
    <div className="logo">
      <span className="logo-mark">
        <span />
      </span>
      <span>RepoPilot</span>
    </div>
  );
}

function AuthScreen({ onAuth }: { onAuth: (user: User) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const data = await api<{ user: User }>(
        `/api/auth/${mode === "login" ? "login" : "signup"}`,
        { method: "POST", body: JSON.stringify({ email, password, name }) },
      );
      onAuth(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to authenticate");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <Logo />
        <p className="eyebrow">YOUR CODE, WITH AN AUTONOMOUS COPILOT</p>
        <h1>
          {mode === "login" ? "Welcome back." : "Start building with clarity."}
        </h1>
        <p className="auth-copy">
          RepoPilot is an autonomous coding agent. Point it at a repository,
          describe the change, and it investigates, edits, runs your tests and
          fixes what breaks — with guardrails you control.
        </p>
        <div className="oauth-row">
          <a className="oauth" href="/api/auth/oauth/google">
            <GoogleLogo /> Continue with Google
          </a>
          <a className="oauth" href="/api/auth/oauth/github">
            <GitHubLogo /> Continue with GitHub
          </a>
        </div>
        <div className="divider">
          <span>or use your email</span>
        </div>
        <form onSubmit={submit} className="auth-form">
          {mode === "signup" && (
            <label>
              Name
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                autoComplete="name"
              />
            </label>
          )}
          <label>
            Email
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              autoComplete="email"
            />
          </label>
          <label>
            Password
            <input
              type="password"
              required
              minLength={12}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 12 characters"
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
            />
          </label>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          <button className="primary wide" disabled={busy}>
            {busy
              ? "Working…"
              : mode === "login"
                ? "Continue"
                : "Create account"}{" "}
            <ChevronRight size={17} />
          </button>
        </form>
        <div className="auth-footer">
          {mode === "login" ? (
            <>
              New to RepoPilot?{" "}
              <button onClick={() => setMode("signup")}>
                Create an account
              </button>
              <a href="/reset">Forgot password?</a>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <button onClick={() => setMode("login")}>Sign in</button>
            </>
          )}
        </div>
      </section>
    </main>
  );
}

type Meta = { Icon: LucideIcon; title: string; body: string; tone?: string };

function eventMeta(e: Event): Meta {
  const d = e.data || {};
  switch (e.kind) {
    case "run_started":
      return { Icon: Sparkles, title: "Run started", body: d.task || "" };
    case "plan":
      return {
        Icon: ListChecks,
        title: "Plan",
        body: (d.steps || []).join("  ·  "),
      };
    case "message":
      return { Icon: MessageSquare, title: "Working notes", body: d.text || "" };
    case "tool_call":
      return {
        Icon: Terminal,
        title: "Tool · " + d.tool,
        body: d.args ? JSON.stringify(d.args, null, 0) : "",
      };
    case "tool_result":
      return {
        Icon: d.ok ? Check : AlertTriangle,
        title: "Result · " + d.tool,
        body: String(d.output || "").slice(0, 800),
        tone: d.ok ? "" : "warn",
      };
    case "auto_approved":
      return {
        Icon: Zap,
        title: "Auto-approved · " + d.tool,
        body: d.reason || "",
      };
    case "refused":
      return {
        Icon: Ban,
        title: "Refused · " + d.tool,
        body: d.reason || "",
        tone: "warn",
      };
    case "auto_verify": {
      const round = d.round ?? "?";
      if (d.status === "running")
        return {
          Icon: Terminal,
          title: `Verifying · round ${round}`,
          body: [d.test_command, d.lint_command].filter(Boolean).join("  ·  "),
        };
      if (d.status === "passed")
        return {
          Icon: Check,
          title: `Checks passed · round ${round}`,
          body: "Tests and linter are green.",
          tone: "ok",
        };
      if (d.status === "failed")
        return {
          Icon: AlertTriangle,
          title: `Checks failed · round ${round}`,
          body: `${d.problems ?? "Some"} problem(s) sent back to the agent to fix.`,
          tone: "warn",
        };
      return {
        Icon: Ban,
        title: "Verification stopped",
        body: d.message || "",
      };
    }
    case "approval_requested":
      return {
        Icon: ShieldCheck,
        title: "Approval needed · " + d.tool,
        body: d.reason || "",
      };
    case "approval_decided":
      return {
        Icon: d.approved ? Check : X,
        title: d.approved ? "Approved" : "Rejected",
        body: d.note || "",
      };
    default:
      return {
        Icon: Check,
        title: e.kind.replaceAll("_", " "),
        body: d.summary || d.task || d.tool || d.message || "",
      };
  }
}

function EventRow({ event }: { event: Event }) {
  const { Icon, title, body, tone } = eventMeta(event);
  const bodyIsBlock = body.includes("\n") || body.length > 160;
  return (
    <div className={tone ? `event-card ${tone}` : "event-card"}>
      <div className="event-icon">
        <Icon size={16} />
      </div>
      <div className="event-body">
        <strong>{title}</strong>
        {body &&
          (bodyIsBlock ? (
            <pre>{body}</pre>
          ) : (
            <p>{body}</p>
          ))}
      </div>
    </div>
  );
}

function App({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [demos, setDemos] = useState<Demo[]>([]);
  const [modes, setModes] = useState<ApprovalMode[]>(["ask", "auto"]);
  const [approvalMode, setApprovalMode] = useState<ApprovalMode>("ask");
  const [autoVerify, setAutoVerify] = useState(true);
  const [active, setActive] = useState<Session | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [repo, setRepo] = useState("");
  const [task, setTask] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [dark, setDark] = useState(localStorage.getItem("rp-theme") === "dark");
  const [mobile, setMobile] = useState(false);
  const lastEventId = useRef(0);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("rp-theme", dark ? "dark" : "light");
  }, [dark]);
  useEffect(() => {
    api<Config>("/api/config")
      .then((c) => {
        setDemos(c.demos);
        if (c.approval_modes?.length) setModes(c.approval_modes);
        if (typeof c.auto_verify === "boolean") setAutoVerify(c.auto_verify);
      })
      .catch(() => {});
    loadSessions();
  }, []);
  useEffect(() => {
    if (!modes.includes(approvalMode)) setApprovalMode("ask");
  }, [modes, approvalMode]);
  async function loadSessions() {
    const list = await api<Session[]>("/api/sessions");
    setSessions(list);
    if (!active && list[0]) setActive(list[0]);
  }
  async function add(source: { demo: string } | { repo_url: string }) {
    setBusy(true);
    setNotice("");
    try {
      const s = await api<Session>("/api/sessions", {
        method: "POST",
        body: JSON.stringify(source),
      });
      await loadSessions();
      setActive(s);
      setTask(
        s.kind === "demo"
          ? demos.find((d) => d.id === s.analysis?.demo_id)?.task || ""
          : "",
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not load repository");
    } finally {
      setBusy(false);
    }
  }
  async function startRun() {
    if (!active || task.trim().length < 5) return;
    setBusy(true);
    setNotice("");
    setEvents([]);
    setRun(null);
    lastEventId.current = 0;
    try {
      const r = await api<Run>(`/api/sessions/${active.id}/runs`, {
        method: "POST",
        body: JSON.stringify({
          task,
          approval_mode: approvalMode,
          mode: active.kind === "demo" ? "simulated" : "live",
        }),
      });
      setRun(r);
      poll(r.id);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not start run");
    } finally {
      setBusy(false);
    }
  }
  async function poll(id: string) {
    const loop = async () => {
      try {
        const data = await api<{ run: Run; events: Event[] }>(
          `/api/runs/${id}/events?after=${lastEventId.current}`,
        );
        setRun(data.run);
        if (data.events.length) {
          lastEventId.current = data.events[data.events.length - 1].id;
          setEvents((prev) => [...prev, ...data.events]);
        }
        if (!TERMINAL_STATUSES.includes(data.run.status)) setTimeout(loop, 900);
      } catch (e) {
        setNotice(e instanceof Error ? e.message : "Run polling stopped");
      }
    };
    loop();
  }
  async function decide(id: string, approved: boolean) {
    await api(`/api/approvals/${id}`, {
      method: "POST",
      body: JSON.stringify({ approved, note: "" }),
    });
    if (run) poll(run.id);
  }
  const pending = events.find(
    (e) =>
      e.kind === "approval_requested" &&
      !events.some(
        (d) =>
          d.kind === "approval_decided" &&
          d.data.approval_id === e.data.approval_id,
      ),
  );
  const activeInfo = MODE_INFO.find((m) => m.id === approvalMode)!;
  const liveModes = MODE_INFO.filter((m) => modes.includes(m.id));
  return (
    <div className="app-shell">
      <aside className={mobile ? "sidebar open" : "sidebar"}>
        <div className="side-top">
          <Logo />
          <button
            className="icon-btn mobile-only"
            onClick={() => setMobile(false)}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>
        <button
          className="new-run"
          onClick={() => {
            setActive(null);
            setRun(null);
            setEvents([]);
            setMobile(false);
          }}
        >
          <Plus size={17} /> New run
        </button>
        <div className="side-label">WORKSPACES</div>
        <div className="history">
          {sessions.map((s) => (
            <button
              key={s.id}
              className={
                active?.id === s.id ? "history-item active" : "history-item"
              }
              onClick={() => {
                setActive(s);
                setMobile(false);
              }}
            >
              <Code2 size={15} />
              <span>{s.name}</span>
              <small>{s.status === "ready" ? "Ready" : "Loading"}</small>
            </button>
          ))}
        </div>
        <div className="side-bottom">
          <div className="account">
            <div className="avatar">
              {(user.name || user.email)[0].toUpperCase()}
            </div>
            <div>
              <strong>{user.name || "Your account"}</strong>
              <small>{user.plan} plan</small>
            </div>
          </div>
          <button
            className="icon-btn"
            onClick={() => setDark(!dark)}
            aria-label="Toggle theme"
          >
            {dark ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <button
            className="icon-btn"
            onClick={async () => {
              await api("/api/auth/logout", { method: "POST" });
              onLogout();
            }}
            aria-label="Sign out"
          >
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      <main className="main-shell">
        <header className="main-header">
          <button
            className="icon-btn mobile-only"
            onClick={() => setMobile(true)}
            aria-label="Open menu"
          >
            <Menu size={19} />
          </button>
          <div>
            <span className="crumb">Workspace</span>
            <h2>{active?.name || "A quiet place to start"}</h2>
          </div>
          <div className="header-status">
            <span className="status-dot" /> Gemini connected
          </div>
        </header>
        {notice && (
          <div className="toast" role="alert">
            {notice}
            <button onClick={() => setNotice("")}>
              <X size={15} />
            </button>
          </div>
        )}
        <section className="conversation">
          {!active ? (
            <div className="empty-state">
              <div className="empty-mark">
                <Sparkles size={27} />
              </div>
              <p className="eyebrow">REPOPILOT AGENT</p>
              <h1>
                Describe the change.
                <br />
                <em>Watch it get done.</em>
              </h1>
              <p>
                Bring a public repository or choose a demo. RepoPilot inspects
                it, makes the change, runs your tests and keeps fixing errors
                until the checks are green.
              </p>
              <div className="quick-actions">
                {demos.slice(0, 3).map((d) => (
                  <button key={d.id} onClick={() => add({ demo: d.id })}>
                    <Sparkles size={15} />
                    {d.title}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="welcome-message">
                <div className="message-icon">
                  <Bot size={17} />
                </div>
                <div>
                  <strong>Ready when you are.</strong>
                  <p>
                    {active.name} is loaded. Describe the change you want the
                    agent to make.
                  </p>
                </div>
              </div>
              {events.map((e) => (
                <EventRow event={e} key={e.id} />
              ))}
              {pending && (
                <div className="approval-card">
                  <div>
                    <span className="approval-kicker">
                      ACTION NEEDS YOUR EYES
                    </span>
                    <h3>{pending.data.tool}</h3>
                    <p>{pending.data.reason}</p>
                  </div>
                  <div className="approval-preview">
                    <pre>{pending.data.preview}</pre>
                  </div>
                  <div className="approval-actions">
                    <button
                      className="reject"
                      onClick={() => decide(pending.data.approval_id, false)}
                    >
                      <X size={16} /> Reject
                    </button>
                    <button
                      className="primary"
                      onClick={() => decide(pending.data.approval_id, true)}
                    >
                      <Check size={16} /> Approve
                    </button>
                  </div>
                </div>
              )}
              {run && TERMINAL_STATUSES.includes(run.status) && (
                <div
                  className={
                    run.status === "completed"
                      ? "result-card success"
                      : "result-card"
                  }
                >
                  <div className="result-icon">
                    {run.status === "completed" ? (
                      <Check size={19} />
                    ) : (
                      <X size={19} />
                    )}
                  </div>
                  <div>
                    <strong>
                      {run.status === "completed"
                        ? "Run complete"
                        : "Run " + run.status.replaceAll("_", " ")}
                    </strong>
                    <p>{run.summary || run.error}</p>
                    <small>
                      {run.cost_usd
                        ? `$${run.cost_usd.toFixed(4)} estimated · `
                        : ""}
                      {run.tests_passed == null
                        ? "Tests not run"
                        : run.tests_passed
                          ? "Tests passed"
                          : "Tests failed"}
                    </small>
                    {run.diff && (
                      <details className="diff">
                        <summary>View diff</summary>
                        <pre>{run.diff}</pre>
                      </details>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
        <footer className="composer-wrap">
          {active && (
            <div className="mode-row">
              <span className="mode-label">Autonomy</span>
              <div className="mode-switch" role="tablist" aria-label="Autonomy level">
                {liveModes.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    role="tab"
                    aria-selected={approvalMode === id}
                    className={
                      approvalMode === id ? "mode-option active" : "mode-option"
                    }
                    onClick={() => setApprovalMode(id)}
                  >
                    <Icon size={14} />
                    {label}
                  </button>
                ))}
              </div>
              <span className="mode-hint">
                {activeInfo.hint}
                {approvalMode === "agent" && autoVerify
                  ? " Auto-verifies and fixes failures."
                  : ""}
              </span>
            </div>
          )}
          {!active ? (
            <div className="repo-entry">
              <input
                value={repo}
                onChange={(e) => setRepo(e.target.value)}
                placeholder="Paste a public GitHub repository URL"
              />
              <button
                className="primary"
                disabled={!repo || busy}
                onClick={() => add({ repo_url: repo })}
              >
                <Send size={16} /> Load repository
              </button>
            </div>
          ) : (
            <div className="composer">
              <textarea
                value={task}
                onChange={(e) => setTask(e.target.value)}
                placeholder="Describe a bug or a small change…"
                rows={2}
              />
              <button
                className="primary send"
                disabled={
                  busy || task.trim().length < 5 || active.status !== "ready"
                }
                onClick={startRun}
                aria-label="Run agent"
              >
                <Send size={18} />
              </button>
            </div>
          )}
          <div className="composer-note">
            <span>{activeInfo.hint}</span>
            <span>RepoPilot may send read code to Gemini.</span>
          </div>
        </footer>
      </main>
    </div>
  );
}

function Root() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => {
    Promise.all([
      api<{ user: User | null }>("/api/auth/me"),
      api<{ auth_required: boolean }>("/api/config"),
    ])
      .then(([auth, config]) =>
        setUser(
          auth.user ||
            (!config.auth_required
              ? {
                  id: "guest",
                  email: "",
                  name: "Guest",
                  plan: "free",
                  email_verified: false,
                }
              : null),
        ),
      )
      .catch(() => setUser(null));
  }, []);
  if (user === undefined)
    return (
      <div className="loading-screen">
        <div className="spinner" />
      </div>
    );
  return user ? (
    <App user={user} onLogout={() => setUser(null)} />
  ) : (
    <AuthScreen onAuth={setUser} />
  );
}

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
