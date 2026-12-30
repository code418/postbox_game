import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { QueueStatsDto, ReportSummaryDto, ReviewReportResult, SessionDto } from "../../functions/src/_reviewTypes";
import { ApiError, api, fetchBlob, loadToken, saveFile } from "./api.ts";
import { cached, invalidate, useLiveEvents, useResource } from "./hooks.ts";
import { commandAppliesIn, keyToCommand, nextCentre, type Command, type View } from "./keys.ts";
import type { DecisionState } from "./decision.ts";
import { cypherName } from "./monarchs.ts";
import { signed } from "./format.ts";
import { Workspace, type CentreView, type DuplicateRejection, type WorkspaceHandle } from "./components/Workspace.tsx";
import { HistoryList, Queue, applyQueueFilters, type HistoryFilters, type QueueFilters } from "./components/Lists.tsx";
import { OsmView } from "./components/OsmView.tsx";
import { StatusView } from "./components/StatusView.tsx";
import { PlayersView } from "./components/PlayersView.tsx";
import { PostboxesView } from "./components/PostboxesView.tsx";
import { FlagsView } from "./components/FlagsView.tsx";
import { BatchRejectDialog, HelpDialog, TopBar, Toasts, type Toast } from "./components/Chrome.tsx";
import { createLatestGate, pruneBatch, summariseBatchResults } from "./queue.ts";
import { clusterOf, findClusters, orderByCluster } from "./clusters.ts";

// Live updates push queue changes; this slow poll is only a safety net.
const SAFETY_POLL_MS = 120_000;
const LIVE_DEBOUNCE_MS = 300;
const GO_PREFIX_MS = 1_200;

export function App() {
  const [hasToken] = useState(() => loadToken() !== null);
  const session = useResource(hasToken ? "session" : null, api.session);

  if (!hasToken || (session.error instanceof ApiError && session.error.status === 401)) {
    return (
      <main className="gate">
        <h1>Open the link from your terminal</h1>
        <p>
          The review server prints a link with a one-time key when it starts. Open that link, or restart the server with
          <code> npm run review-dashboard -- --reviewer &lt;uid&gt;</code> in <code>functions/</code>.
        </p>
      </main>
    );
  }
  if (session.error) {
    return (
      <main className="gate">
        <h1>Can't reach the review server</h1>
        <p>{session.error.message}</p>
        <button type="button" onClick={session.reload}>Try again</button>
      </main>
    );
  }
  if (!session.data) return <main className="gate"><p className="muted">Connecting to the review server.</p></main>;
  return <Dashboard session={session.data} />;
}

interface HistoryState {
  rows: ReportSummaryDto[];
  nextBefore: string | null;
  loading: boolean;
  error: string | null;
}

function Dashboard({ session }: { session: SessionDto }) {
  const [view, setView] = useState<View>("queue");
  const [pending, setPending] = useState<ReportSummaryDto[] | null>(null);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [stats, setStats] = useState<QueueStatsDto | null>(null);
  // Half-made decisions, kept per report so moving away and back keeps them.
  const drafts = useRef(new Map<string, DecisionState>());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filters, setFilters] = useState<QueueFilters>({ type: "all", photosOnly: false });
  const [batch, setBatch] = useState<Set<string>>(new Set());
  const [batchOpen, setBatchOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [centre, setCentre] = useState<CentreView>("map");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [historyFilters, setHistoryFilters] = useState<HistoryFilters>({ status: "all", type: "all", search: "" });
  const [history, setHistory] = useState<HistoryState>({ rows: [], nextBefore: null, loading: false, error: null });
  const [historySelected, setHistorySelected] = useState<string | null>(null);
  const [playerUid, setPlayerUid] = useState<string | null>(null);
  const [playerSearch, setPlayerSearch] = useState("");
  const [postboxId, setPostboxId] = useState<string | null>(null);
  const [postboxSearch, setPostboxSearch] = useState("");
  const workspace = useRef<WorkspaceHandle>(null);
  // Drops queue responses that started before a newer request or a decision.
  const [pendingGate] = useState(createLatestGate);
  const goTimer = useRef<number | null>(null);
  const toastSeq = useRef(0);

  const toast = useCallback((t: Omit<Toast, "id">) => {
    const id = ++toastSeq.current;
    setToasts((ts) => [...ts.slice(-3), { ...t, id }]);
  }, []);

  // ── pending queue ─────────────────────────────────────────────────────────
  const loadPending = useCallback(() => {
    const token = pendingGate.begin();
    api.pending().then(
      (r) => {
        if (!pendingGate.isCurrent(token)) return;
        setPending(r.reports);
        setStats(r.stats);
        setPendingError(null);
        // Reports decided elsewhere leave the batch too.
        setBatch((b) => pruneBatch(b, r.reports.map((x) => x.id)) ?? b);
      },
      (e: Error) => {
        if (pendingGate.isCurrent(token)) setPendingError(e.message);
      },
    );
  }, [pendingGate]);
  useEffect(() => {
    loadPending();
    const t = window.setInterval(loadPending, SAFETY_POLL_MS);
    return () => window.clearInterval(t);
  }, [loadPending]);

  // Live updates: a burst of changes becomes one reload. `reportsVersion`
  // tells other views (OSM edits) to refresh too.
  const [reportsVersion, setReportsVersion] = useState(0);
  const liveTimer = useRef<number | null>(null);
  const live = useLiveEvents(() => {
    if (liveTimer.current !== null) return;
    liveTimer.current = window.setTimeout(() => {
      liveTimer.current = null;
      loadPending();
      setReportsVersion((v) => v + 1);
      // Someone else's decision can change these pages too.
      invalidate("player:");
      invalidate("postbox:");
    }, LIVE_DEBOUNCE_MS);
  });

  // Clusters come from the whole queue, so a duplicate hidden by a filter
  // still counts; the visible list keeps each cluster together.
  const clusters = useMemo(() => (pending ? findClusters(pending) : []), [pending]);
  const visible = useMemo(() => (pending ? orderByCluster(applyQueueFilters(pending, filters), clusters) : []), [pending, filters, clusters]);

  // Keep a valid selection: the first visible report when the current one goes.
  useEffect(() => {
    if (visible.length === 0) setSelectedId(null);
    else if (selectedId === null || !visible.some((r) => r.id === selectedId)) setSelectedId(visible[0].id);
  }, [visible, selectedId]);

  // Warm the next report's detail and context (Firestore only, never Overpass).
  useEffect(() => {
    const i = visible.findIndex((r) => r.id === selectedId);
    const next = i >= 0 ? visible[i + 1] : undefined;
    if (!next) return;
    const t = window.setTimeout(() => {
      void cached(`detail:${next.id}`, () => api.detail(next.id)).catch(() => undefined);
      void cached(`context:${next.id}`, () => api.context(next.id)).catch(() => undefined);
    }, 400);
    return () => window.clearTimeout(t);
  }, [visible, selectedId]);

  const forgetReport = (id: string) => {
    drafts.current.delete(id);
    // Player and postbox pages list reports and cyphers a decision changes.
    invalidate("player:");
    invalidate("postbox:");
    invalidate(`detail:${id}`);
    invalidate(`impact:${id}`);
    // Neighbouring reports list this one's status in their context.
    invalidate("context:");
  };

  /** Takes rejected or accepted reports out of the queue and caches. */
  const dropFromQueue = (ids: ReadonlyArray<string>) => {
    pendingGate.bump();
    setPending((p) => p?.filter((r) => !ids.includes(r.id)) ?? p);
    setBatch((b) => {
      const n = new Set(b);
      ids.forEach((id) => n.delete(id));
      return n;
    });
    ids.forEach(forgetReport);
    setHistory((h) => ({ ...h, rows: [] }));
  };

  const onDecided = async (summary: ReportSummaryDto, decision: DecisionState, result: ReviewReportResult, duplicates: DuplicateRejection | null) => {
    const leaving = new Set([summary.id, ...(duplicates?.ids ?? [])]);
    const i = visible.findIndex((r) => r.id === summary.id);
    const next = visible.slice(i + 1).find((r) => !leaving.has(r.id)) ?? visible.slice(0, Math.max(0, i)).reverse().find((r) => !leaving.has(r.id)) ?? null;
    setSelectedId(next?.id ?? null);
    dropFromQueue([summary.id]);

    // The rest of the cluster, rejected only now that the accept succeeded.
    let dupText = "";
    let dupOk = true;
    if (duplicates && duplicates.ids.length > 0) {
      try {
        const { results } = await api.batchReject(duplicates.ids, duplicates.note);
        dropFromQueue(results.filter((r) => r.ok).map((r) => r.reportId));
        const s = summariseBatchResults(results);
        dupText = ` Duplicates: ${s.text.charAt(0).toLowerCase()}${s.text.slice(1)}`;
        dupOk = s.ok;
      } catch (e) {
        dupText = ` Rejecting the duplicates failed: ${(e as Error).message}`;
        dupOk = false;
      }
    }

    if (result.status === "rejected") {
      toast({ text: `Report rejected.${dupText}`, tone: dupOk ? "ok" : "error" });
    } else {
      const links: NonNullable<Toast["links"]> = [{ label: "Open in iD", href: result.osmEditUrl }];
      if (result.osmChangesetPath) {
        links.push({
          label: "Download .osc",
          onClick: () => void fetchBlob(api.oscPath(summary.id)).then((b) => saveFile(`report-${summary.id}.osc`, b)),
        });
      }
      const text = summary.type === "missing_postbox"
        ? "Postbox added."
        : `Cypher changed to ${cypherName(decision.cypher.kind === "key" ? decision.cypher.key : null)}. ` +
          (result.rescoredClaims === 0
            ? "No claims needed rescoring."
            : `${result.rescoredClaims} claims rescored, ${result.affectedUsers} players' totals changed (${signed(result.rescoreTotalDelta)} points).`);
      const osc = result.osmChangesetPath ? "" : " No .osc was made, so build one under OSM edits.";
      toast({ text: `${text}${osc}${dupText}`, tone: dupOk ? "ok" : "error", links });
    }
    loadPending();
  };

  const batchReject = async (note: string) => {
    const ids = [...batch];
    const { results } = await api.batchReject(ids, note);
    const failed = results.filter((r) => !r.ok);
    dropFromQueue(results.filter((r) => r.ok).map((r) => r.reportId));
    setBatch(new Set(failed.map((f) => f.reportId)));
    const summary = summariseBatchResults(results);
    toast({ text: summary.text, tone: summary.ok ? "ok" : "error" });
    loadPending();
  };

  const reopen = async (summary: ReportSummaryDto) => {
    await api.reopen(summary.id);
    forgetReport(summary.id);
    setHistory((h) => ({ ...h, rows: h.rows.filter((r) => r.id !== summary.id) }));
    toast({ text: "Report reopened: it's back in the queue.", tone: "ok" });
    loadPending();
  };

  // ── cross-links between views ─────────────────────────────────────────────
  const openPlayer = (uid: string) => {
    setPlayerUid(uid);
    setView("players");
  };
  const openPostbox = (id: string) => {
    setPostboxId(id);
    setView("postboxes");
  };
  /** A pending report opens in the queue (filters cleared so it shows); a
   *  reviewed one in History, searched by its id. */
  const openReport = (reportId: string, isPending: boolean) => {
    if (isPending) {
      setFilters({ type: "all", photosOnly: false });
      setSelectedId(reportId);
      setView("queue");
    } else {
      setHistoryFilters({ status: "all", type: "all", search: reportId });
      setHistorySelected(reportId);
      setView("history");
    }
  };

  // ── history ───────────────────────────────────────────────────────────────
  const loadHistory = useCallback((reset: boolean, before: string | null) => {
    setHistory((h) => ({ ...h, loading: true }));
    api.history({ ...historyFilters, before: reset ? null : before }).then(
      (r) => setHistory((h) => ({ rows: reset ? r.reports : [...h.rows, ...r.reports], nextBefore: r.nextBefore, loading: false, error: null })),
      (e: Error) => setHistory((h) => ({ ...h, loading: false, error: e.message })),
    );
  }, [historyFilters]);
  useEffect(() => {
    if (view === "history") loadHistory(true, null);
  }, [view, loadHistory]);
  useEffect(() => {
    if (history.rows.length > 0 && (historySelected === null || !history.rows.some((r) => r.id === historySelected))) {
      setHistorySelected(history.rows[0].id);
    }
  }, [history.rows, historySelected]);

  // ── keyboard ──────────────────────────────────────────────────────────────
  const move = (delta: number) => {
    const rows = view === "history" ? history.rows : visible;
    const current = view === "history" ? historySelected : selectedId;
    if (rows.length === 0) return;
    const i = rows.findIndex((r) => r.id === current);
    const next = rows[Math.min(rows.length - 1, Math.max(0, (i < 0 ? 0 : i) + delta))];
    if (view === "history") setHistorySelected(next.id);
    else setSelectedId(next.id);
  };

  const toggleBatch = (id: string) =>
    setBatch((b) => {
      const n = new Set(b);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const dispatch = (cmd: Command) => {
    switch (cmd.type) {
      case "next":
        return move(1);
      case "prev":
        return move(-1);
      case "view":
        return setView(cmd.view);
      case "help":
        return setHelp(true);
      case "focusSearch":
        document.querySelector<HTMLInputElement>("[data-search]")?.focus();
        return;
      case "goPrefix":
        goTimer.current = window.setTimeout(() => {
          goTimer.current = null;
        }, GO_PREFIX_MS);
        return;
      case "toggleBatch":
        if (view === "queue" && selectedId) toggleBatch(selectedId);
        return;
      case "batchReject":
        if (view === "queue" && batch.size > 0) setBatchOpen(true);
        return;
      case "centreView":
        if (view === "queue" || view === "history") setCentre((c) => nextCentre(c, session.aerialAvailable));
        return;
      default:
        if (view === "queue" || view === "history") workspace.current?.run(cmd);
    }
  };
  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;
  const viewRef = useRef(view);
  viewRef.current = view;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Open dialogs (lightbox, help, batch reject) handle their own keys.
      if (document.querySelector("dialog[open]")) return;
      const t = e.target as HTMLElement | null;
      const inTextField =
        (t instanceof HTMLInputElement && !["checkbox", "radio", "button", "submit"].includes(t.type)) ||
        t instanceof HTMLTextAreaElement ||
        t instanceof HTMLSelectElement ||
        t?.isContentEditable === true;
      const goPending = goTimer.current !== null;
      if (goPending && goTimer.current !== null) {
        window.clearTimeout(goTimer.current);
        goTimer.current = null;
      }
      const cmd = keyToCommand(
        { key: e.key, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, inTextField },
        workspace.current?.mode() ?? "idle",
        goPending,
      );
      // Commands for another view stay with the browser (arrow keys scroll).
      if (!cmd || !commandAppliesIn(cmd, viewRef.current)) return;
      e.preventDefault();
      dispatchRef.current(cmd);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ── render ────────────────────────────────────────────────────────────────
  const queueSelected = visible.find((r) => r.id === selectedId) ?? null;
  const historyRow = history.rows.find((r) => r.id === historySelected) ?? null;
  const shown = view === "history" ? historyRow : queueSelected;

  return (
    <div className="app">
      <TopBar session={session} view={view} onView={setView} pendingCount={pending?.length ?? null} live={live} onHelp={() => setHelp(true)} />
      {view === "osm" ? (
        <OsmView notify={(text) => toast({ text, tone: "ok" })} reportsVersion={reportsVersion} />
      ) : view === "status" ? (
        <StatusView />
      ) : view === "players" ? (
        <PlayersView uid={playerUid} onUid={setPlayerUid} search={playerSearch} onSearch={setPlayerSearch} onOpenReport={openReport} />
      ) : view === "flags" ? (
        <FlagsView onOpenPlayer={openPlayer} />
      ) : view === "postboxes" ? (
        <PostboxesView id={postboxId} onId={setPostboxId} search={postboxSearch} onSearch={setPostboxSearch} onOpenPlayer={openPlayer} onOpenReport={openReport} />
      ) : (
        <div className="panes">
          {view === "queue" ? (
            <Queue
              rows={visible}
              total={pending?.length ?? 0}
              stats={stats}
              selectedId={selectedId}
              batch={batch}
              clusters={clusters}
              hiddenInBatch={[...batch].filter((id) => !visible.some((r) => r.id === id)).length}
              filters={filters}
              onFilters={setFilters}
              onSelect={setSelectedId}
              onToggleBatch={toggleBatch}
              onBatchReject={() => setBatchOpen(true)}
              onClearBatch={() => setBatch(new Set())}
              loading={pending === null}
              error={pendingError}
            />
          ) : (
            <HistoryList
              rows={history.rows}
              selectedId={historySelected}
              filters={historyFilters}
              onFilters={setHistoryFilters}
              onSelect={setHistorySelected}
              onMore={() => loadHistory(false, history.nextBefore)}
              hasMore={history.nextBefore !== null}
              loading={history.loading}
              error={history.error}
            />
          )}
          {shown ? (
            <Workspace
              key={`${view}:${shown.id}`}
              summary={shown}
              session={session}
              readOnly={view === "history"}
              centre={centre}
              onCentre={setCentre}
              onDecided={(s, d, r, dup) => void onDecided(s, d, r, dup)}
              cluster={view === "queue" ? clusterOf(shown.id, clusters) : null}
              pendingRows={pending ?? []}
              onReopen={view === "history" ? reopen : undefined}
              draft={view === "queue" ? drafts.current.get(shown.id) : undefined}
              onDraft={view === "queue" ? (d) => drafts.current.set(shown.id, d) : undefined}
              onOpenPlayer={openPlayer}
              onOpenPostbox={openPostbox}
              handle={workspace}
            />
          ) : (
            <section className="pane pane-empty">
              <p>{view === "queue" ? (pending === null ? "Loading the queue." : "All caught up.") : "Pick a reviewed report."}</p>
            </section>
          )}
        </div>
      )}
      <Toasts toasts={toasts} onDismiss={(id) => setToasts((ts) => ts.filter((t) => t.id !== id))} />
      {help && <HelpDialog onClose={() => setHelp(false)} />}
      {batchOpen && (
        <BatchRejectDialog
          count={batch.size}
          presets={session.rejectPresets}
          noteMax={session.noteMax}
          onConfirm={batchReject}
          onClose={() => setBatchOpen(false)}
        />
      )}
    </div>
  );
}
