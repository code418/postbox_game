// Keyboard map for the review queue. Pure: (key event, decision mode,
// whether "g" was just pressed) → command. The App wires commands to actions.

export type DecisionMode = "idle" | "accept" | "reject";
export type View = "queue" | "history" | "osm" | "flags" | "players" | "postboxes" | "status";

export type Command =
  | { type: "next" }
  | { type: "prev" }
  | { type: "stageAccept" }
  | { type: "stageReject" }
  /** 1–9 = a cypher in reign order, 0 = plain. Stages an accept from idle. */
  | { type: "cypher"; digit: number }
  /** 0-based reject preset. */
  | { type: "preset"; index: number }
  | { type: "confirm"; override: boolean }
  | { type: "cancel" }
  | { type: "toggleBatch" }
  | { type: "batchReject" }
  | { type: "focusNote" }
  | { type: "focusReference" }
  | { type: "photos" }
  | { type: "osmLayer" }
  /** Cycle the centre pane: map, aerial (when available), Street View. */
  | { type: "centreView" }
  | { type: "openEditor" }
  | { type: "goPrefix" }
  | { type: "view"; view: View }
  /** Focus the search box of the current view, if it has one. */
  | { type: "focusSearch" }
  | { type: "help" };

export interface KeyInput {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  /** Focus is in a text input/textarea/select: only Esc and Enter count. */
  inTextField: boolean;
}

/** A letter's case follows Shift alone, so Caps Lock can't turn r into R. */
function normaliseLetter(e: KeyInput): KeyInput {
  if (!/^[a-z]$/i.test(e.key)) return e;
  return { ...e, key: e.shiftKey ? e.key.toUpperCase() : e.key.toLowerCase() };
}

export function keyToCommand(input: KeyInput, mode: DecisionMode, goPending: boolean): Command | null {
  // Leave browser and OS shortcuts alone.
  if (input.ctrlKey || input.metaKey || input.altKey) return null;
  const e = normaliseLetter(input);

  if (e.inTextField) {
    if (e.key === "Escape") return { type: "cancel" };
    if (e.key === "Enter" && mode !== "idle") return { type: "confirm", override: e.shiftKey };
    return null;
  }

  if (goPending) {
    if (e.key === "q") return { type: "view", view: "queue" };
    if (e.key === "h") return { type: "view", view: "history" };
    if (e.key === "o") return { type: "view", view: "osm" };
    if (e.key === "s") return { type: "view", view: "status" };
    if (e.key === "p") return { type: "view", view: "players" };
    if (e.key === "b") return { type: "view", view: "postboxes" };
    if (e.key === "f") return { type: "view", view: "flags" };
    return null;
  }

  switch (e.key) {
    case "j":
    case "ArrowDown":
      return { type: "next" };
    case "k":
    case "ArrowUp":
      return { type: "prev" };
    case "a":
      return { type: "stageAccept" };
    case "r":
      return { type: "stageReject" };
    case "R":
      return { type: "batchReject" };
    case "x":
      return { type: "toggleBatch" };
    case "n":
      return { type: "focusNote" };
    case "f":
      return { type: "focusReference" };
    case "p":
      return { type: "photos" };
    case "o":
      return { type: "osmLayer" };
    case "v":
      return { type: "centreView" };
    case "e":
      return { type: "openEditor" };
    case "g":
      return { type: "goPrefix" };
    case "?":
      return { type: "help" };
    case "/":
      return { type: "focusSearch" };
    case "Escape":
      return { type: "cancel" };
    case "Enter":
      return mode === "idle" ? null : { type: "confirm", override: e.shiftKey };
    default:
      break;
  }

  if (/^[0-9]$/.test(e.key)) {
    const digit = Number(e.key);
    if (mode === "reject") return digit >= 1 ? { type: "preset", index: digit - 1 } : null;
    return { type: "cypher", digit };
  }
  return null;
}

/** The shortcut sheet shown by "?", grouped. */
export const SHORTCUTS: ReadonlyArray<{ group: string; keys: ReadonlyArray<[string, string]> }> = [
  {
    group: "Move around",
    keys: [
      ["j or ↓", "Next report"],
      ["k or ↑", "Previous report"],
      ["p", "Open photos"],
      ["o", "Show live OSM post boxes on the map"],
      ["v", "Cycle the map, aerial imagery and Street View"],
      ["e", "Open this spot in the iD editor"],
      ["g then q, h, o, f, p, b or s", "Queue, history, OSM edits, flags, players, postboxes or status"],
      ["/", "Search (History, Flags, Players, Postboxes)"],
      ["?", "This list"],
    ],
  },
  {
    group: "Decide",
    keys: [
      ["a", "Start accepting"],
      ["1 to 9", "Accept with a cypher (reign order)"],
      ["0", "Accept as plain, no cypher"],
      ["r", "Start rejecting, then 1 to 9 picks a reason"],
      ["n / f", "Type a note / a reference"],
      ["Enter", "Confirm"],
      ["Shift+Enter", "Confirm despite a warning (duplicate, or the cypher it already has)"],
      ["Esc", "Cancel"],
    ],
  },
  {
    group: "Batch",
    keys: [
      ["x", "Add to or remove from the batch"],
      ["Shift+R", "Reject the whole batch"],
    ],
  },
];

/** What the report's centre pane shows above the photos. */
export type CentreView = "map" | "aerial" | "street";

/** The view after `current` when v is pressed. */
export function nextCentre(current: CentreView, aerialAvailable: boolean): CentreView {
  if (current === "map") return aerialAvailable ? "aerial" : "street";
  if (current === "aerial") return "street";
  return "map";
}

/** Views that show a report (and so take report and decision commands). */
const REPORT_VIEWS: ReadonlySet<View> = new Set(["queue", "history"]);
/** Views with a search box for "/". */
const SEARCH_VIEWS: ReadonlySet<View> = new Set(["history", "flags", "players", "postboxes"]);

/**
 * Whether `cmd` does anything in `view`. Commands that don't are left to the
 * browser (no preventDefault), so arrow keys still scroll the other views and
 * j/k don't move the queue's hidden selection.
 */
export function commandAppliesIn(cmd: Command, view: View): boolean {
  switch (cmd.type) {
    case "view":
    case "goPrefix":
    case "help":
      return true;
    case "focusSearch":
      return SEARCH_VIEWS.has(view);
    case "toggleBatch":
    case "batchReject":
      return view === "queue";
    default:
      return REPORT_VIEWS.has(view);
  }
}
