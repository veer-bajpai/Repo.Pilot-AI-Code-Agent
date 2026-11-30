import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { api, errText } from "../api";
import type { Config, User } from "../types";
import { Brand } from "./Shell";

type Mode = "login" | "signup" | "forgot" | "reset" | "verify";

/** Sign-in for SaaS mode. Also handles #/reset/<token> and #/verify/<token> links from emails. */
export function AuthScreen({ config, onAuth }: { config: Config; onAuth: (u: User) => void }) {
  const fromHash = () => {
    const m = location.hash.match(/^#\/(reset|verify)\/([\w-]{16,})/);
    return m ? { mode: m[1] as Mode, token: m[2] } : null;
  };
  const initial = fromHash();
  const [mode, setMode] = useState<Mode>(initial?.mode || "login");
  const [token, setToken] = useState(initial?.token || "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initial?.mode === "verify" && initial.token) {
      setBusy(true);
      api<{ user: User }>("/api/auth/verify", { method: "POST", body: { token: initial.token } })
        .then((d) => {
          location.hash = "#/";
          onAuth(d.user);
        })
        .catch((e) => {
          setError(errText(e));
          setMode("login");
        })
        .finally(() => setBusy(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setInfo("");
    setBusy(true);
    try {
      if (mode === "login" || mode === "signup") {
        const d = await api<{ user: User; verification_token?: string }>(`/api/auth/${mode}`, {
          method: "POST",
          body: mode === "login" ? { email, password } : { email, password, name },
        });
        onAuth(d.user);
      } else if (mode === "forgot") {
        const d = await api<{ ok: boolean; reset_token?: string }>("/api/auth/password-reset/request", { method: "POST", body: { email } });
        if (d.reset_token) {
          setToken(d.reset_token);
          setMode("reset");
          setInfo("Email isn't configured on this server, so the reset code was filled in for you.");
        } else setInfo("If that address has an account, a reset link is on its way.");
      } else if (mode === "reset") {
        const d = await api<{ user: User }>("/api/auth/password-reset/confirm", { method: "POST", body: { token, password } });
        location.hash = "#/";
        onAuth(d.user);
      }
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  const titles: Record<Mode, [string, string]> = {
    login: ["Welcome back.", "Sign in to review what your agent proposes."],
    signup: ["Every change, reviewed by you.", "RepoPilot reads the code, plans, edits and runs the tests, and waits for your approval before each step."],
    forgot: ["Reset your password.", "Enter your account email and we'll send a reset link."],
    reset: ["Choose a new password.", "At least 12 characters."],
    verify: ["Verifying your email…", ""],
  };
  const providers = config.oauth_providers || [];

  return (
    <main className="auth" id="main">
      <section className="auth-card">
        <Brand />
        <p className="kicker">Approval-gated AI developer</p>
        <h1>{titles[mode][0]}</h1>
        {titles[mode][1] && <p className="lede">{titles[mode][1]}</p>}
        {(mode === "login" || mode === "signup") && providers.length > 0 && (
          <>
            <div className="oauth-row">
              {providers.includes("github") && (
                <a className="btn btn-quiet wide" href="/api/auth/oauth/github">
                  Continue with GitHub
                </a>
              )}
              {providers.includes("google") && (
                <a className="btn btn-quiet wide" href="/api/auth/oauth/google">
                  Continue with Google
                </a>
              )}
            </div>
            <div className="rule-text">
              <span>or with email</span>
            </div>
          </>
        )}
        {mode !== "verify" && (
          <form onSubmit={submit} className="form">
            {mode === "signup" && (
              <label className="field">
                <span>Name</span>
                <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={160} />
              </label>
            )}
            {mode !== "reset" && (
              <label className="field">
                <span>Email</span>
                <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
              </label>
            )}
            {mode === "reset" && (
              <label className="field">
                <span>Reset code</span>
                <input required minLength={16} value={token} onChange={(e) => setToken(e.target.value)} className="mono" />
              </label>
            )}
            {mode !== "forgot" && (
              <label className="field">
                <span>{mode === "reset" ? "New password" : "Password"}</span>
                <input
                  type="password"
                  required
                  minLength={mode === "login" ? 1 : 12}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                />
                {mode !== "login" && <small className="hint">At least 12 characters.</small>}
              </label>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            {info && <p className="form-info">{info}</p>}
            <button className="btn btn-ink wide" disabled={busy}>
              {busy ? "Working…" : { login: "Sign in", signup: "Create account", forgot: "Send reset link", reset: "Set password", verify: "" }[mode]}
              <ArrowRight size={16} />
            </button>
          </form>
        )}
        <p className="auth-switch">
          {mode === "login" && (
            <>
              New here?{" "}
              <button type="button" className="link" onClick={() => setMode("signup")}>
                Create an account
              </button>{" "}
              ·{" "}
              <button type="button" className="link" onClick={() => setMode("forgot")}>
                Forgot password?
              </button>
            </>
          )}
          {mode !== "login" && (
            <>
              Have an account?{" "}
              <button type="button" className="link" onClick={() => setMode("login")}>
                Sign in
              </button>
            </>
          )}
        </p>
      </section>
    </main>
  );
}
