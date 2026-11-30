import { useMemo, useState } from "react";

type Line = { kind: "ctx" | "add" | "del"; text: string; a: number | null; b: number | null };
type Hunk = { header: string; lines: Line[] };
export type ParsedFile = { path: string; added: number; removed: number; hunks: Hunk[]; isNew: boolean };

/** Parse `git diff` output or a single difflib unified diff into files and hunks. */
export function parseDiff(text: string): ParsedFile[] {
  const files: ParsedFile[] = [];
  let file: ParsedFile | null = null;
  let hunk: Hunk | null = null;
  let a = 0,
    b = 0;
  const start = (path: string) => {
    file = { path, added: 0, removed: 0, hunks: [], isNew: false };
    files.push(file);
    hunk = null;
  };
  for (const raw of (text || "").split("\n")) {
    if (raw.startsWith("diff --git")) {
      start(raw.split(" b/").slice(1).join(" b/") || raw);
      continue;
    }
    if (raw.startsWith("--- ")) {
      if (!file || (file as ParsedFile).hunks.length) start("");
      if (raw.includes("/dev/null")) (file as unknown as ParsedFile).isNew = true;
      continue;
    }
    if (raw.startsWith("+++ ")) {
      const p = raw.slice(4).replace(/^b\//, "").trim();
      if (file && !(file as ParsedFile).path) (file as ParsedFile).path = p;
      continue;
    }
    if (raw.startsWith("index ") || raw.startsWith("new file mode") || raw.startsWith("deleted file mode") || raw.startsWith("similarity") || raw.startsWith("rename ")) continue;
    if (raw.startsWith("@@")) {
      if (!file) start("");
      const m = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      a = m ? +m[1] : 1;
      b = m ? +m[2] : 1;
      hunk = { header: raw, lines: [] };
      (file as unknown as ParsedFile).hunks.push(hunk);
      continue;
    }
    if (!hunk || !file) continue;
    const f = file as ParsedFile;
    const h = hunk as Hunk;
    if (raw.startsWith("+")) {
      h.lines.push({ kind: "add", text: raw.slice(1), a: null, b: b++ });
      f.added++;
    } else if (raw.startsWith("-")) {
      h.lines.push({ kind: "del", text: raw.slice(1), a: a++, b: null });
      f.removed++;
    } else if (raw.startsWith("\\")) {
      continue;
    } else {
      h.lines.push({ kind: "ctx", text: raw.slice(1), a: a++, b: b++ });
    }
  }
  return files.filter((f) => f.hunks.length);
}

function splitRows(h: Hunk) {
  const rows: [Line | null, Line | null][] = [];
  let i = 0;
  while (i < h.lines.length) {
    const l = h.lines[i];
    if (l.kind === "ctx") {
      rows.push([l, l]);
      i++;
      continue;
    }
    const dels: Line[] = [],
      adds: Line[] = [];
    while (i < h.lines.length && h.lines[i].kind === "del") dels.push(h.lines[i++]);
    while (i < h.lines.length && h.lines[i].kind === "add") adds.push(h.lines[i++]);
    for (let k = 0; k < Math.max(dels.length, adds.length); k++) rows.push([dels[k] || null, adds[k] || null]);
  }
  return rows;
}

const SIGN = { add: "+", del: "−", ctx: " " } as const;

export function DiffView({ text, mode, showFileHeaders = true, maxHeight }: { text: string; mode: "unified" | "split"; showFileHeaders?: boolean; maxHeight?: number }) {
  const files = useMemo(() => parseDiff(text), [text]);
  if (!files.length) return <pre className="code-out">{text || "(no changes)"}</pre>;
  return (
    <div className="diff" style={maxHeight ? { maxHeight, overflow: "auto" } : undefined} role="region" aria-label="Code changes" tabIndex={0}>
      {files.map((f, fi) => (
        <section key={fi + f.path} className="diff-file">
          {showFileHeaders && (
            <header className="diff-file-head">
              <span className="mono">{f.path}</span>
              {f.isNew && <span className="chip chip-info">new file</span>}
              <span className="add-n">+{f.added}</span>
              <span className="del-n">−{f.removed}</span>
            </header>
          )}
          {f.hunks.map((h, hi) => (
            <table key={hi} className={"diff-table " + mode}>
              {mode === "split" ? (
                <colgroup>
                  <col className="col-n" />
                  <col />
                  <col className="col-n" />
                  <col />
                </colgroup>
              ) : (
                <colgroup>
                  <col className="col-n" />
                  <col className="col-n" />
                  <col className="col-s" />
                  <col />
                </colgroup>
              )}
              <tbody>
                <tr className="d-hunk">
                  <td colSpan={mode === "split" ? 4 : 4}>{h.header}</td>
                </tr>
                {mode === "unified"
                  ? h.lines.map((l, li) => (
                      <tr key={li} className={"d-" + l.kind}>
                        <td className="d-n">{l.a ?? ""}</td>
                        <td className="d-n">{l.b ?? ""}</td>
                        <td className="d-s" aria-hidden="true">{SIGN[l.kind]}</td>
                        <td className="d-c">
                          <span className="sr-only">{l.kind === "add" ? "added: " : l.kind === "del" ? "removed: " : ""}</span>
                          {l.text || " "}
                        </td>
                      </tr>
                    ))
                  : splitRows(h).map(([L, R], ri) => (
                      <tr key={ri}>
                        <td className="d-n">{L?.a ?? ""}</td>
                        <td className={"d-c " + (L ? "d-" + L.kind : "d-empty")}>{L ? L.text || " " : ""}</td>
                        <td className="d-n">{R?.b ?? ""}</td>
                        <td className={"d-c " + (R ? "d-" + R.kind : "d-empty")}>{R ? R.text || " " : ""}</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          ))}
        </section>
      ))}
    </div>
  );
}

export function useDiffMode(): ["unified" | "split", (m: "unified" | "split") => void] {
  const [mode, setMode] = useState<"unified" | "split">(() => {
    try {
      return (localStorage.getItem("rp-diff") as "unified" | "split") || "unified";
    } catch {
      return "unified";
    }
  });
  return [
    mode,
    (m) => {
      setMode(m);
      try {
        localStorage.setItem("rp-diff", m);
      } catch {
        /* storage may be unavailable */
      }
    },
  ];
}

export function DiffToggle({ mode, onChange }: { mode: "unified" | "split"; onChange: (m: "unified" | "split") => void }) {
  return (
    <div className="seg" role="group" aria-label="Diff layout">
      {(["unified", "split"] as const).map((m) => (
        <button key={m} type="button" aria-pressed={mode === m} className={mode === m ? "on" : ""} onClick={() => onChange(m)}>
          {m === "unified" ? "Unified" : "Split"}
        </button>
      ))}
    </div>
  );
}
