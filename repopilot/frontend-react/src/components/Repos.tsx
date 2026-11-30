import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ChevronRight, File, Folder, Search, Trash2 } from "lucide-react";
import { api, errText } from "../api";
import { useApp } from "../store";
import type { SearchHit, Session } from "../types";
import { AddRepoForm, DemoList } from "./Home";
import { Modal } from "./Shell";

export function ReposPage({ sid }: { sid?: string }) {
  const { sessions, go, refreshSessions, toast, config } = useApp();
  const current = sessions.find((s) => s.id === sid) || sessions.find((s) => s.status === "ready");
  const remove = async (s: Session) => {
    if (!confirm(`Remove ${s.name} and its run history?`)) return;
    try {
      await api(`/api/sessions/${s.id}`, { method: "DELETE" });
      await refreshSessions();
      toast(`Removed ${s.name}`, "ok");
      if (s.id === sid) go({ name: "repos" });
    } catch (e) {
      toast(errText(e), "bad");
    }
  };
  return (
    <div className="page repos" id="main">
      <header className="page-head">
        <p className="kicker">Repositories</p>
        <h1>Your workspaces</h1>
        <p className="lede">
          You can keep up to {config.limits.sessions_per_owner} repositories at a time. They're removed automatically after 24 hours.
        </p>
      </header>
      <div className="repos-grid">
        <section>
          <ul className="repo-table" aria-label="Repositories">
            {sessions.length === 0 && <li className="muted">Nothing loaded yet.</li>}
            {sessions.map((s) => (
              <li key={s.id} className={current?.id === s.id ? "on" : ""}>
                <button type="button" className="repo-pick" onClick={() => go({ name: "repos", sid: s.id })}>
                  <span className={"dot tone-" + (s.status === "ready" ? "ok" : s.status === "cloning" ? "warn" : "bad")} aria-hidden="true" />
                  <span>
                    <strong>{s.name}</strong>
                    <small>
                      {s.status === "ready"
                        ? `${s.analysis?.files ?? "?"} files · ${(s.analysis?.languages || []).map((l) => l.language).join(", ") || "—"} · ${s.analysis?.test_command || "no test command"}`
                        : s.status === "cloning"
                          ? "Cloning…"
                          : s.error}
                    </small>
                  </span>
                </button>
                <a className="btn btn-quiet btn-sm" href={`#/r/${s.id}`}>
                  Review
                </a>
                <button type="button" className="icon-btn" aria-label={`Remove ${s.name}`} onClick={() => remove(s)}>
                  <Trash2 size={15} />
                </button>
              </li>
            ))}
          </ul>
          <h2 className="section-title">Add a repository</h2>
          <AddRepoForm />
          <h2 className="section-title">Or try a demo</h2>
          <DemoList />
        </section>
        <section className="browser-col">{current && current.status === "ready" ? <Browser session={current} /> : <p className="muted">Pick a ready repository to browse its files.</p>}</section>
      </div>
    </div>
  );
}

type Node = { name: string; path: string; dir: boolean; children: Node[] };
function buildTree(paths: string[]): Node {
  const root: Node = { name: "", path: "", dir: true, children: [] };
  for (const p of paths) {
    let cur = root;
    const parts = p.split("/");
    parts.forEach((part, i) => {
      const leaf = i === parts.length - 1;
      let next = cur.children.find((c) => c.name === part && c.dir === !leaf);
      if (!next) {
        next = { name: part, path: parts.slice(0, i + 1).join("/"), dir: !leaf, children: [] };
        cur.children.push(next);
      }
      cur = next;
    });
  }
  const sort = (n: Node) => {
    n.children.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1));
    n.children.forEach(sort);
  };
  sort(root);
  return root;
}

function TreeNode({ node, depth, onOpen }: { node: Node; depth: number; onOpen: (p: string) => void }) {
  const [open, setOpen] = useState(depth < 1);
  if (!node.dir)
    return (
      <li>
        <button type="button" className="tree-row" style={{ paddingLeft: 10 + depth * 14 }} onClick={() => onOpen(node.path)}>
          <File size={14} aria-hidden="true" /> {node.name}
        </button>
      </li>
    );
  return (
    <li>
      <button type="button" className="tree-row dir" style={{ paddingLeft: 10 + depth * 14 }} aria-expanded={open} onClick={() => setOpen(!open)}>
        <ChevronRight size={13} className={open ? "rot" : ""} aria-hidden="true" />
        <Folder size={14} aria-hidden="true" /> {node.name}
      </button>
      {open && (
        <ul>
          {node.children.map((c) => (
            <TreeNode key={c.path} node={c} depth={depth + 1} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </li>
  );
}

function Browser({ session }: { session: Session }) {
  const [files, setFiles] = useState<string[] | null>(null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setFiles(null);
    setHits(null);
    api<{ files: { path: string }[] }>(`/api/sessions/${session.id}/tree`)
      .then((r) => setFiles(r.files.map((f) => f.path)))
      .catch((e) => setError(errText(e)));
  }, [session.id]);
  const tree = useMemo(() => buildTree(files || []), [files]);
  const search = async (e: FormEvent) => {
    e.preventDefault();
    if (!q.trim()) return setHits(null);
    setBusy(true);
    try {
      setHits(await api<SearchHit[]>(`/api/sessions/${session.id}/search?q=${encodeURIComponent(q.trim())}`));
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="browser card">
      <header className="browser-head">
        <h2>{session.name}</h2>
        <form onSubmit={search} className="search-box" role="search">
          <Search size={15} aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the code (same search the agent uses)" aria-label="Search the code" />
          <button className="btn btn-quiet btn-sm" disabled={busy}>
            {busy ? "…" : "Search"}
          </button>
        </form>
      </header>
      {error && <p className="form-error">{error}</p>}
      {hits ? (
        <div className="hits">
          <button type="button" className="link small" onClick={() => setHits(null)}>
            ← Back to files
          </button>
          {hits.length === 0 && <p className="muted">No matches. Try an identifier name.</p>}
          {hits.map((h, i) => (
            <button type="button" key={i} className="hit" onClick={() => setOpen(h.path)}>
              <span className="mono">
                {h.path}:{h.start_line}-{h.end_line}
              </span>
              <span className="muted small">score {h.score}</span>
              <pre>{h.snippet}</pre>
            </button>
          ))}
        </div>
      ) : files === null ? (
        <p className="muted">Loading files…</p>
      ) : (
        <ul className="tree" aria-label="Files">
          {tree.children.map((n) => (
            <TreeNode key={n.path} node={n} depth={0} onOpen={setOpen} />
          ))}
        </ul>
      )}
      <p className="hint">Secret files (.env, keys, credentials) and the .git folder are hidden, exactly as they are from the agent.</p>
      {open && <FileViewer sid={session.id} path={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

export function FileViewer({ sid, path, onClose }: { sid: string; path: string; onClose: () => void }) {
  const [data, setData] = useState<{ content: string; lines: number; truncated: boolean; size: number } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api(`/api/sessions/${sid}/file?path=${encodeURIComponent(path)}`)
      .then(setData)
      .catch((e) => setError(errText(e)));
  }, [sid, path]);
  return (
    <Modal title={path} onClose={onClose} wide>
      {error && <p className="form-error">{error}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && (
        <>
          <p className="muted small">
            {data.lines} lines · {(data.size / 1024).toFixed(1)} KB · current state of the workspace{data.truncated ? " · truncated" : ""}
          </p>
          <div className="file-view" tabIndex={0}>
            <table>
              <tbody>
                {data.content.split("\n").map((l, i, arr) =>
                  i === arr.length - 1 && l === "" ? null : (
                    <tr key={i}>
                      <td className="d-n">{i + 1}</td>
                      <td className="d-c">{l || " "}</td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Modal>
  );
}
