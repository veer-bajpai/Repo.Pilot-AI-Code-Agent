import { useEffect, useMemo, useRef, useState } from "react";
import { Command, Laptop, LogOut, Moon, Search, Sun, WifiOff, X } from "lucide-react";
import { api } from "../api";
import { useApp, type Route } from "../store";

export function Brand() {
  return (
    <a className="brand" href="#/" aria-label="RepoPilot home">
      Repo<em>Pilot</em>
    </a>
  );
}

export function AiBadge() {
  const { ai, config } = useApp();
  const tone = !ai.checked ? "muted" : ai.available ? "ok" : config.ai_available ? "bad" : "muted";
  const text = !ai.checked ? "Checking AI…" : ai.available ? `Gemini live · ${config.model}` : config.ai_available ? "Live AI unavailable" : "Demo mode · live AI off";
  return (
    <span className={"ai-badge tone-" + tone} title={ai.reason || ""} role="status">
      <i aria-hidden="true" />
      {text}
    </span>
  );
}

const TABS: { label: string; route: Route; match: Route["name"][] }[] = [
  { label: "Review", route: { name: "home" }, match: ["home", "repo"] },
  { label: "History", route: { name: "history" }, match: ["history"] },
  { label: "Repositories", route: { name: "repos" }, match: ["repos"] },
  { label: "Settings", route: { name: "settings" }, match: ["settings"] },
];

export function TopBar({ lastRepo }: { lastRepo?: string }) {
  const { route, go, prefs, setPrefs, setPaletteOpen, user, config, online } = useApp();
  const next = prefs.theme === "light" ? "dark" : prefs.theme === "dark" ? "system" : "light";
  const ThemeIcon = prefs.theme === "light" ? Sun : prefs.theme === "dark" ? Moon : Laptop;
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Brand />
        <nav className="tabs" aria-label="Main">
          {TABS.map((t) => {
            const on = t.match.includes(route.name);
            const target: Route = t.route.name === "home" && lastRepo ? { name: "repo", sid: lastRepo } : t.route;
            return (
              <button key={t.label} type="button" className={on ? "on" : ""} aria-current={on ? "page" : undefined} onClick={() => go(target)}>
                {t.label}
              </button>
            );
          })}
        </nav>
        <div className="topbar-right">
          {!online && (
            <span className="chip chip-bad">
              <WifiOff size={13} /> Offline
            </span>
          )}
          <AiBadge />
          <button type="button" className="icon-btn" onClick={() => setPaletteOpen(true)} aria-label="Open command palette" title="Command palette (Ctrl/⌘ K)">
            <Command size={16} />
          </button>
          <button type="button" className="icon-btn" onClick={() => setPrefs({ theme: next })} aria-label={`Theme: ${prefs.theme}. Switch to ${next}`} title={`Theme: ${prefs.theme}`}>
            <ThemeIcon size={16} />
          </button>
          {config.auth_required && user && <AccountChip />}
        </div>
      </div>
    </header>
  );
}

function AccountChip() {
  const { user, setUser, go } = useApp();
  if (!user) return null;
  return (
    <div className="account-chip">
      <button type="button" className="avatar" onClick={() => go({ name: "settings" })} title={user.email} aria-label="Account settings">
        {(user.name || user.email || "?")[0].toUpperCase()}
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label="Sign out"
        title="Sign out"
        onClick={async () => {
          await api("/api/auth/logout", { method: "POST" }).catch(() => {});
          setUser(null);
        }}
      >
        <LogOut size={16} />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ toasts */
export function Toasts() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={"toast tone-" + t.tone}>
          <span>{t.text}</span>
          <button type="button" aria-label="Dismiss" onClick={() => dismissToast(t.id)}>
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ command palette */
export type PaletteAction = { id: string; label: string; hint?: string; run: () => void; group: string };

export function Palette({ actions }: { actions: PaletteAction[] }) {
  const { paletteOpen, setPaletteOpen } = useApp();
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? actions.filter((a) => (a.label + " " + a.group + " " + (a.hint || "")).toLowerCase().includes(s)) : actions;
  }, [q, actions]);
  useEffect(() => {
    if (paletteOpen) {
      setQ("");
      setI(0);
      setTimeout(() => input.current?.focus(), 10);
    }
  }, [paletteOpen]);
  useEffect(() => setI(0), [q]);
  if (!paletteOpen) return null;
  const pick = (a?: PaletteAction) => {
    if (!a) return;
    setPaletteOpen(false);
    a.run();
  };
  return (
    <div className="overlay" onMouseDown={() => setPaletteOpen(false)}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Command palette" onMouseDown={(e) => e.stopPropagation()}>
        <div className="palette-search">
          <Search size={16} aria-hidden="true" />
          <input
            ref={input}
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Jump to a repository, run a demo, change a setting…"
            aria-label="Search commands"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setI((x) => Math.min(shown.length - 1, x + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setI((x) => Math.max(0, x - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                pick(shown[i]);
              } else if (e.key === "Escape") setPaletteOpen(false);
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <ul className="palette-list" role="listbox" aria-label="Commands">
          {shown.length === 0 && <li className="palette-empty">No matching commands.</li>}
          {shown.map((a, k) => (
            <li key={a.id} role="option" aria-selected={k === i}>
              <button type="button" className={k === i ? "on" : ""} onMouseEnter={() => setI(k)} onClick={() => pick(a)}>
                <span className="palette-group">{a.group}</span>
                <span>{a.label}</span>
                {a.hint && <span className="palette-hint">{a.hint}</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ modal */
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const first = box.current?.querySelector<HTMLElement>("input,textarea,button,select");
    first?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={onClose}>
      <div ref={box} className={"modal" + (wide ? " wide" : "")} role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={16} />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

export function Shortcuts() {
  const rows: [string, string][] = [
    ["Ctrl/⌘ K", "Command palette"],
    ["A", "Approve the waiting change"],
    ["R", "Reject the waiting change"],
    ["N", "Write a note to the agent"],
    ["Ctrl/⌘ Enter", "Run the agent"],
    ["Esc", "Close dialogs"],
    ["?", "Show this list"],
  ];
  return (
    <dl className="shortcut-list">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>
            <kbd>{k}</kbd>
          </dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
