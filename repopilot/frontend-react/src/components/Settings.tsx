import { useEffect, useState } from "react";
import { Copy, Key, Trash2 } from "lucide-react";
import { api, errText } from "../api";
import { useApp, type Theme } from "../store";
import type { ApiKey, Usage } from "../types";
import { copyText, fmtCost } from "../util";
import { Shortcuts } from "./Shell";

export function SettingsPage() {
  const { prefs, setPrefs, config, user, toast } = useApp();
  const notifSupported = "Notification" in window;
  const askNotify = async (on: boolean) => {
    if (!on) return setPrefs({ notify: false });
    if (!notifSupported) return toast("This browser doesn't support notifications.", "bad");
    const p = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (p === "granted") setPrefs({ notify: true });
    else toast("Notifications are blocked for this site in your browser settings.", "bad");
  };
  return (
    <div className="page narrow-wide" id="main">
      <header className="page-head">
        <p className="kicker">Settings</p>
        <h1>Make RepoPilot yours</h1>
      </header>

      <section className="settings-block">
        <h2>Appearance</h2>
        <div className="seg" role="radiogroup" aria-label="Theme">
          {(["light", "dark", "system"] as Theme[]).map((t) => (
            <button key={t} type="button" role="radio" aria-checked={prefs.theme === t} className={prefs.theme === t ? "on" : ""} onClick={() => setPrefs({ theme: t })}>
              {t === "light" ? "Paper (light)" : t === "dark" ? "Ink (dark)" : "Match my system"}
            </button>
          ))}
        </div>
      </section>

      <section className="settings-block">
        <h2>When the agent needs you</h2>
        <label className="check">
          <input type="checkbox" checked={prefs.notify} onChange={(e) => askNotify(e.target.checked)} disabled={!notifSupported} />
          <span>
            <b>Desktop notification</b>
            <small>Only when this tab is in the background and an approval is waiting.</small>
          </span>
        </label>
        <label className="check">
          <input type="checkbox" checked={prefs.sound} onChange={(e) => setPrefs({ sound: e.target.checked })} />
          <span>
            <b>Play a short chime</b>
            <small>When a new approval gate opens.</small>
          </span>
        </label>
      </section>

      <section className="settings-block">
        <h2>Keyboard shortcuts</h2>
        <Shortcuts />
      </section>

      {config.auth_required && user && <AccountSection />}

      <section className="settings-block">
        <h2>This server</h2>
        <dl className="kv-list">
          <div>
            <dt>Version</dt>
            <dd>{config.version}</dd>
          </div>
          <div>
            <dt>Model</dt>
            <dd>
              {config.provider} · {config.model}
            </dd>
          </div>
          <div>
            <dt>Tests on your repositories</dt>
            <dd>{config.public_mode ? "Off (public mode). Demos still run their tests." : "On"}</dd>
          </div>
          <div>
            <dt>Per-run limits</dt>
            <dd>
              {config.limits.max_steps} steps · {fmtCost(config.limits.max_cost_usd)} · {config.limits.max_files_changed} files · {config.limits.max_changed_lines} lines
            </dd>
          </div>
          <div>
            <dt>Auto-approve threshold</dt>
            <dd>confidence ≥ {config.limits.auto_confidence_threshold}</dd>
          </div>
          <div>
            <dt>Live runs per hour</dt>
            <dd>{config.limits.runs_per_ip_per_hour} per visitor</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}

function AccountSection() {
  const { user, toast } = useApp();
  const [usage, setUsage] = useState<Usage | null>(null);
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const load = () => {
    api<Usage>("/api/usage").then(setUsage).catch(() => {});
    api<{ keys: ApiKey[] }>("/api/auth/api-keys")
      .then((r) => setKeys(r.keys))
      .catch(() => {});
  };
  useEffect(load, []);
  if (!user) return null;
  const create = async () => {
    if (!name.trim()) return;
    try {
      const r = await api<{ key: string }>("/api/auth/api-keys", { method: "POST", body: { name: name.trim() } });
      setFresh(r.key);
      setName("");
      load();
    } catch (e) {
      toast(errText(e), "bad");
    }
  };
  const revoke = async (k: ApiKey) => {
    if (!confirm(`Revoke the key "${k.name}"? Anything using it will stop working.`)) return;
    try {
      await api(`/api/auth/api-keys/${k.id}`, { method: "DELETE" });
      load();
      toast("Key revoked.", "ok");
    } catch (e) {
      toast(errText(e), "bad");
    }
  };
  const pct = usage ? Math.min(100, Math.round((usage.runs / Math.max(1, usage.limit)) * 100)) : 0;
  return (
    <section className="settings-block">
      <h2>Account</h2>
      <dl className="kv-list">
        <div>
          <dt>Signed in as</dt>
          <dd>
            {user.name ? `${user.name} · ` : ""}
            {user.email} {!user.email_verified && <span className="chip tone-warn">email not verified</span>}
          </dd>
        </div>
        <div>
          <dt>Plan</dt>
          <dd className="cap">{user.plan}</dd>
        </div>
      </dl>
      {usage && (
        <div className="meter">
          <div className="kv">
            <span>Runs this month</span>
            <b>
              {usage.runs} / {usage.limit}
            </b>
          </div>
          <div className={"bar" + (pct >= 85 ? " hot" : "")} role="progressbar" aria-label="Runs this month" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: Math.max(2, pct) + "%" }} />
          </div>
        </div>
      )}
      <h3>API keys for CI</h3>
      <p className="hint">
        Send as <code>X-API-Key</code>. A key is shown once, right after you create it.
      </p>
      {fresh && (
        <div className="fresh-key">
          <code>{fresh}</code>
          <button type="button" className="btn btn-quiet btn-sm" onClick={async () => toast((await copyText(fresh)) ? "Key copied." : "Copy failed.", "ok")}>
            <Copy size={14} /> Copy
          </button>
          <button type="button" className="link small" onClick={() => setFresh(null)}>
            I've saved it
          </button>
        </div>
      )}
      <ul className="key-list">
        {keys.map((k) => (
          <li key={k.id}>
            <Key size={14} aria-hidden="true" /> <b>{k.name}</b>
            <span className="muted small">created {new Date(k.created_at).toLocaleDateString()}</span>
            <button type="button" className="icon-btn" aria-label={`Revoke ${k.name}`} onClick={() => revoke(k)}>
              <Trash2 size={14} />
            </button>
          </li>
        ))}
      </ul>
      <div className="input-row">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Key name, e.g. GitHub Actions" maxLength={100} aria-label="New key name" />
        <button type="button" className="btn btn-ink" onClick={create} disabled={!name.trim()}>
          Create key
        </button>
      </div>
    </section>
  );
}
