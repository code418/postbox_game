import { useEffect, useRef, useState } from "react";
import type { SessionDto } from "../../../functions/src/_reviewTypes";
import { SHORTCUTS, type View } from "../keys.ts";
import { toastLifetimeMs } from "../queue.ts";
import type { LiveState } from "../hooks.ts";

export function TopBar({ session, view, onView, pendingCount, live, onHelp }: {
  session: SessionDto;
  view: View;
  onView: (v: View) => void;
  pendingCount: number | null;
  live: LiveState;
  onHelp: () => void;
}) {
  const tabs: Array<[View, string, string]> = [
    ["queue", "Queue", pendingCount === null ? "" : String(pendingCount)],
    ["history", "History", ""],
    ["osm", "OSM edits", ""],
    ["flags", "Flags", ""],
    ["players", "Players", ""],
    ["postboxes", "Postboxes", ""],
    ["status", "Status", ""],
  ];
  return (
    <header className="topbar">
      <span className="brand">
        <span className="pillar" aria-hidden="true" />
        Postbox review
      </span>
      <nav className="tabs" aria-label="Views">
        {tabs.map(([v, label, count]) => (
          <button key={v} type="button" className={view === v ? "is-on" : undefined} aria-current={view === v ? "page" : undefined} onClick={() => onView(v)}>
            {label}
            {count && <span className="count">{count}</span>}
          </button>
        ))}
      </nav>
      <span className="status">
        {session.maintenanceMode && (
          <span className={`badge ${session.ignoreMaintenance ? "badge-gold" : "badge-red"}`}>
            {session.ignoreMaintenance ? "Maintenance mode on, reviews allowed" : "Maintenance mode on, reviews paused"}
          </span>
        )}
        {session.pointsOverrideActive && <span className="badge">Remote Config points</span>}
        {live === "paused" && (
          <span className="badge badge-gold" title="The server lost its Firestore listener and is reconnecting. Lists may be out of date until it's back.">
            Live updates paused, reconnecting
          </span>
        )}
        {live === "offline" && (
          <span className="badge badge-gold" title="The live-update stream to the review server dropped. Retrying, and the queue still refreshes every 2 minutes.">
            Live updates off, retrying
          </span>
        )}
        <span className="reviewer" title={session.reviewer.uid}>
          {session.reviewer.displayName ?? session.reviewer.uid} on {session.projectId}
        </span>
        <button type="button" className="help-button" onClick={onHelp} aria-label="Keyboard shortcuts">?</button>
      </span>
    </header>
  );
}

/** Opens a <dialog> modally on mount; closing it fires its onClose. */
function useModal() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return ref;
}

export function HelpDialog({ onClose }: { onClose: () => void }) {
  const ref = useModal();
  return (
    <dialog ref={ref} className="sheet" onClose={onClose} aria-labelledby="help-h">
      <h2 id="help-h">Keyboard shortcuts</h2>
      <div className="shortcut-groups">
        {SHORTCUTS.map((g) => (
          <section key={g.group}>
            <h3>{g.group}</h3>
            <dl className="shortcuts">
              {g.keys.map(([k, what]) => (
                <div key={k}>
                  <dt><kbd>{k}</kbd></dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <form method="dialog">
        <button type="submit" className="quiet">Close</button>
      </form>
    </dialog>
  );
}

export function BatchRejectDialog({ count, presets, noteMax, onConfirm, onClose }: {
  count: number;
  presets: ReadonlyArray<string>;
  noteMax: number;
  onConfirm: (note: string) => Promise<void>;
  onClose: () => void;
}) {
  const ref = useModal();
  const [note, setNote] = useState(presets[0] ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tooLong = note.trim().length > noteMax;
  const submit = () => {
    setBusy(true);
    setError(null);
    onConfirm(note.trim()).then(
      () => ref.current?.close(),
      (e: Error) => {
        setBusy(false);
        setError(e.message);
      },
    );
  };
  return (
    <dialog
      ref={ref}
      className="sheet"
      onClose={onClose}
      // Esc would close the dialog while the rejects are still being written.
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      aria-labelledby="batch-h"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && !tooLong) submit();
        }}
      >
        <h2 id="batch-h">Reject {count} report{count === 1 ? "" : "s"}</h2>
        <p>Every reporter sees the same note in their My reports list.</p>
        <ol className="presets">
          {presets.map((p) => (
            <li key={p}>
              <button type="button" className={note === p ? "is-on" : undefined} onClick={() => setNote(p)} disabled={busy}>{p}</button>
            </li>
          ))}
        </ol>
        <label className="field">
          <span className="field-label">
            Note to the reporters
            <span className={`counter${tooLong ? " warn" : ""}`}>{note.trim().length} of {noteMax}</span>
          </span>
          <input value={note} onChange={(e) => setNote(e.target.value)} disabled={busy} autoFocus />
        </label>
        {error && <p className="error-line" role="alert">{error}</p>}
        <div className="confirm-row">
          <button type="submit" className="danger" disabled={busy || tooLong}>
            {busy ? "Rejecting" : `Reject ${count} report${count === 1 ? "" : "s"}`}
            {!busy && <kbd>Enter</kbd>}
          </button>
          <button type="button" className="quiet" onClick={() => ref.current?.close()} disabled={busy}>Cancel</button>
        </div>
      </form>
    </dialog>
  );
}

/** A small button that copies `text` and says so for a moment. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const t = window.setTimeout(() => setState("idle"), 1_500);
    return () => window.clearTimeout(t);
  }, [state]);
  return (
    <button
      type="button"
      className="copy-button"
      onClick={() => navigator.clipboard.writeText(text).then(() => setState("done"), () => setState("failed"))}
      aria-label={`Copy ${label}`}
      title={`Copy ${label}`}
    >
      {state === "done" ? "Copied" : state === "failed" ? "Couldn't copy" : "Copy"}
    </button>
  );
}

export interface Toast {
  id: number;
  text: string;
  tone: "ok" | "error";
  links?: Array<{ label: string; href?: string; onClick?: () => void }>;
}

export function Toasts({ toasts, onDismiss }: { toasts: ReadonlyArray<Toast>; onDismiss: (id: number) => void }) {
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => <ToastItem key={t.id} toast={t} onDismiss={() => onDismiss(t.id)} />)}
    </div>
  );
}

/** One toast. It times out on its own, but never while the pointer or focus is
 *  on it, and a toast with an action stays until it's dismissed. */
function ToastItem({ toast: t, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  const [held, setHeld] = useState(false);
  const lifetime = toastLifetimeMs(t);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  useEffect(() => {
    if (held || lifetime === null) return;
    const timer = window.setTimeout(() => dismiss.current(), lifetime);
    return () => window.clearTimeout(timer);
  }, [held, lifetime]);
  return (
    <div
      className={`toast toast-${t.tone}`}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeld(false);
      }}
    >
      <span>{t.text}</span>
      {t.links?.map((l) =>
        l.href ? (
          <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer">{l.label}</a>
        ) : (
          <button key={l.label} type="button" className="link" onClick={l.onClick}>{l.label}</button>
        ),
      )}
      <button type="button" className="toast-x" onClick={onDismiss} aria-label="Dismiss">×</button>
    </div>
  );
}
