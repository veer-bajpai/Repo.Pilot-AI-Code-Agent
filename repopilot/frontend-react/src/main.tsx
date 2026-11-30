import { Component, StrictMode, useEffect, useMemo, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource-variable/newsreader/opsz-italic.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./styles.css";
import { api, errText, setAuthMode } from "./api";
import { AppProvider, useApp } from "./store";
import type { Config, User } from "./types";
import { isTyping } from "./util";
import { AuthScreen } from "./components/Auth";
import { HistoryPage } from "./components/History";
import { Home, useAddSession } from "./components/Home";
import { ReposPage } from "./components/Repos";
import { SettingsPage } from "./components/Settings";
import { Modal, Palette, Shortcuts, Toasts, TopBar, type PaletteAction } from "./components/Shell";
import { Workspace } from "./components/Workspace";

function Shell() {
  const { route, sessions, go, setPaletteOpen, paletteOpen, setPrefs, config, ai } = useApp();
  const [help, setHelp] = useState(false);
  const { add } = useAddSession();
  const lastRepo = route.name === "repo" ? route.sid : undefined;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(!paletteOpen);
      } else if (e.key === "?" && !isTyping(e.target)) {
        e.preventDefault();
        setHelp(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paletteOpen, setPaletteOpen]);

  const actions = useMemo<PaletteAction[]>(
    () => [
      { id: "home", group: "Go to", label: "Start page", run: () => go({ name: "home" }) },
      { id: "history", group: "Go to", label: "History", run: () => go({ name: "history" }) },
      { id: "repos", group: "Go to", label: "Repositories", run: () => go({ name: "repos" }) },
      { id: "settings", group: "Go to", label: "Settings", run: () => go({ name: "settings" }) },
      ...sessions.map((s) => ({ id: "s" + s.id, group: "Repository", label: s.name, hint: s.status === "ready" ? "review" : s.status, run: () => go({ name: "repo" as const, sid: s.id }) })),
      ...sessions.filter((s) => s.status === "ready").map((s) => ({ id: "b" + s.id, group: "Browse", label: s.name, hint: "files & search", run: () => go({ name: "repos" as const, sid: s.id }) })),
      ...config.demos.map((d) => ({ id: "d" + d.id, group: "Demo", label: d.title, run: () => add({ demo: d.id }, d.task) })),
      { id: "t-light", group: "Theme", label: "Paper (light)", run: () => setPrefs({ theme: "light" }) },
      { id: "t-dark", group: "Theme", label: "Ink (dark)", run: () => setPrefs({ theme: "dark" }) },
      { id: "t-sys", group: "Theme", label: "Match my system", run: () => setPrefs({ theme: "system" }) },
      { id: "help", group: "Help", label: "Keyboard shortcuts", hint: "?", run: () => setHelp(true) },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sessions, config.demos, go, setPrefs],
  );

  let page: ReactNode;
  switch (route.name) {
    case "repo":
      page = <Workspace key={route.sid} sid={route.sid} rid={route.rid} />;
      break;
    case "history":
      page = <HistoryPage />;
      break;
    case "repos":
      page = <ReposPage sid={route.sid} />;
      break;
    case "settings":
      page = <SettingsPage />;
      break;
    default:
      page = <Home />;
  }
  return (
    <>
      <a className="skip" href="#main" onClick={(e) => (e.preventDefault(), document.getElementById("main")?.focus())}>
        Skip to content
      </a>
      <TopBar lastRepo={lastRepo} />
      {!config.git_available && <div className="banner tone-bad">git isn't installed on the RepoPilot server, so repositories can't be loaded. Install git and restart.</div>}
      {config.ai_available && ai.checked && !ai.available && <div className="banner tone-warn">Live AI is unavailable right now: {ai.reason} The built-in demos still work.</div>}
      {page}
      <Palette actions={actions} />
      <Toasts />
      {help && (
        <Modal title="Keyboard shortcuts" onClose={() => setHelp(false)}>
          <Shortcuts />
        </Modal>
      )}
    </>
  );
}

function Root() {
  const [boot, setBoot] = useState<{ config: Config; user: User | null } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    (async () => {
      try {
        const config = await api<Config>("/api/config");
        setAuthMode(config.auth_required);
        let user: User | null = null;
        if (config.auth_required) {
          user = await api<{ user: User }>("/api/auth/me")
            .then((r) => r.user)
            .catch(async () => {
              const ok = await fetch("/api/auth/refresh", { method: "POST", credentials: "include" }).then((r) => r.ok).catch(() => false);
              return ok ? (await api<{ user: User }>("/api/auth/me")).user : null;
            });
        } else user = { id: "guest", email: "", name: "Guest", plan: "free", email_verified: false };
        setBoot({ config, user });
      } catch (e) {
        setError(errText(e));
      }
    })();
  }, []);
  if (error)
    return (
      <main className="page narrow" id="main">
        <p className="kicker">Can't start</p>
        <h1>RepoPilot couldn't reach its server.</h1>
        <p className="lede">{error}</p>
        <button className="btn btn-ink" onClick={() => location.reload()}>
          Try again
        </button>
      </main>
    );
  if (!boot)
    return (
      <div className="boot" aria-busy="true">
        <span className="brand">
          Repo<em>Pilot</em>
        </span>
      </div>
    );
  return (
    <AppProvider config={boot.config} initialUser={boot.user}>
      <Gate />
    </AppProvider>
  );
}

function Gate() {
  const { user, setUser, config } = useApp();
  useEffect(() => {
    const out = () => setUser(null);
    window.addEventListener("rp:signed-out", out);
    return () => window.removeEventListener("rp:signed-out", out);
  }, [setUser]);
  if (config.auth_required && !user) return <AuthScreen config={config} onAuth={setUser} />;
  return <Shell />;
}

class Boundary extends Component<{ children: ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) {
    return { err };
  }
  render() {
    if (this.state.err)
      return (
        <main className="page narrow">
          <p className="kicker">Something broke</p>
          <h1>The page hit an error.</h1>
          <pre className="code-out">{this.state.err.message}</pre>
          <button className="btn btn-ink" onClick={() => location.reload()}>
            Reload
          </button>
        </main>
      );
    return this.props.children;
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Boundary>
      <Root />
    </Boundary>
  </StrictMode>,
);
