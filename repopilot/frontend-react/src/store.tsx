import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, errText } from "./api";
import type { AiStatus, Config, Session, User } from "./types";

/* ------------------------------------------------------------------ preferences */
export type Theme = "light" | "dark" | "system";
export type Prefs = { theme: Theme; notify: boolean; sound: boolean; diffMode: "unified" | "split" };
const PREFS_KEY = "rp-prefs";
function loadPrefs(): Prefs {
  const d: Prefs = { theme: "system", notify: false, sound: false, diffMode: "unified" };
  try {
    return { ...d, ...JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") };
  } catch {
    return d;
  }
}

/* ------------------------------------------------------------------ routing (hash) */
export type Route =
  | { name: "home" }
  | { name: "repo"; sid: string; rid?: string }
  | { name: "history" }
  | { name: "repos"; sid?: string }
  | { name: "settings" };

export function parseHash(h: string): Route {
  const p = h.replace(/^#\/?/, "").split("/").filter(Boolean);
  if (p[0] === "r" && p[1]) return { name: "repo", sid: p[1], rid: p[2] === "run" ? p[3] : undefined };
  if (p[0] === "history") return { name: "history" };
  if (p[0] === "repos") return { name: "repos", sid: p[1] };
  if (p[0] === "settings") return { name: "settings" };
  return { name: "home" };
}
export function hrefFor(r: Route): string {
  switch (r.name) {
    case "repo":
      return `#/r/${r.sid}${r.rid ? `/run/${r.rid}` : ""}`;
    case "history":
      return "#/history";
    case "repos":
      return `#/repos${r.sid ? "/" + r.sid : ""}`;
    case "settings":
      return "#/settings";
    default:
      return "#/";
  }
}

/* ------------------------------------------------------------------ toasts */
export type Toast = { id: number; text: string; tone: "ok" | "bad" | "info" };

type Ctx = {
  config: Config;
  ai: AiStatus;
  user: User | null;
  setUser: (u: User | null) => void;
  sessions: Session[];
  refreshSessions: () => Promise<Session[]>;
  route: Route;
  go: (r: Route) => void;
  prefs: Prefs;
  setPrefs: (p: Partial<Prefs>) => void;
  toast: (text: string, tone?: Toast["tone"]) => void;
  toasts: Toast[];
  dismissToast: (id: number) => void;
  paletteOpen: boolean;
  setPaletteOpen: (v: boolean) => void;
  online: boolean;
};

const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside provider");
  return c;
};

export function AppProvider({ config, initialUser, children }: { config: Config; initialUser: User | null; children: ReactNode }) {
  const [user, setUser] = useState<User | null>(initialUser);
  const [ai, setAi] = useState<AiStatus>({ available: false, checked: false });
  const [sessions, setSessions] = useState<Session[]>([]);
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash));
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const tid = useRef(0);
  const cloneTimer = useRef<number | undefined>(undefined);

  const toast = useCallback((text: string, tone: Toast["tone"] = "info") => {
    const id = ++tid.current;
    setToasts((t) => [...t.slice(-3), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "bad" ? 7000 : 4000);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const refreshSessions = useCallback(async () => {
    const list = await api<Session[]>("/api/sessions");
    setSessions(list);
    window.clearTimeout(cloneTimer.current);
    if (list.some((s) => s.status === "cloning")) cloneTimer.current = window.setTimeout(() => refreshSessions().catch(() => {}), 1500);
    return list;
  }, []);

  const go = useCallback((r: Route) => {
    const h = hrefFor(r);
    if (location.hash !== h) location.hash = h;
    else setRoute(r);
  }, []);

  const setPrefs = useCallback((p: Partial<Prefs>) => {
    setPrefsState((old) => {
      const next = { ...old, ...p };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const on = () => setRoute(parseHash(location.hash));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  useEffect(() => {
    const up = () => setOnline(true),
      down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  // Theme: explicit choice or follow the OS.
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = prefs.theme === "dark" || (prefs.theme === "system" && mq.matches);
      document.documentElement.dataset.theme = dark ? "dark" : "light";
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [prefs.theme]);

  useEffect(() => {
    if (!user) return;
    refreshSessions().catch((e) => toast(errText(e), "bad"));
  }, [user, refreshSessions, toast]);

  useEffect(() => {
    if (!config.ai_available) {
      setAi({ available: false, checked: true, reason: "Live AI isn't configured on this server. The built-in demos still work." });
      return;
    }
    api<{ available: boolean; reason?: string; model?: string }>("/api/ai/status")
      .then((r) => setAi({ ...r, checked: true }))
      .catch((e) => setAi({ available: false, checked: true, reason: errText(e) }));
  }, [config.ai_available]);

  const value = useMemo<Ctx>(
    () => ({ config, ai, user, setUser, sessions, refreshSessions, route, go, prefs, setPrefs, toast, toasts, dismissToast, paletteOpen, setPaletteOpen, online }),
    [config, ai, user, sessions, refreshSessions, route, go, prefs, setPrefs, toast, toasts, dismissToast, paletteOpen, online],
  );
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

/* ------------------------------------------------------------------ approval alerts */
export function useApprovalAlert(pending: number, label: string) {
  const { prefs } = useApp();
  const last = useRef(0);
  useEffect(() => {
    document.title = pending > 0 ? `(${pending}) Approval needed · RepoPilot` : "RepoPilot";
    if (pending > last.current) {
      if (prefs.sound) chime();
      if (prefs.notify && document.hidden && "Notification" in window && Notification.permission === "granted") {
        try {
          new Notification("RepoPilot needs your approval", { body: label, tag: "rp-approval" });
        } catch {
          /* some browsers only allow notifications from a service worker */
        }
      }
    }
    last.current = pending;
  }, [pending, label, prefs.sound, prefs.notify]);
  useEffect(() => () => void (document.title = "RepoPilot"), []);
}

function chime() {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new Ctx();
    const o = ctx.createOscillator(),
      g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(880, ctx.currentTime);
    o.frequency.setValueAtTime(660, ctx.currentTime + 0.12);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.4);
    setTimeout(() => ctx.close(), 600);
  } catch {
    /* audio unavailable */
  }
}
