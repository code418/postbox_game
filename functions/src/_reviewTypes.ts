// Wire types shared by the reviewReport core (reports.ts), the local review
// dashboard server (scripts/review_dashboard/) and its React frontend
// (admin_dashboard/, via `import type`).
//
// MUST stay import-free and type-only (string unions, no enums, no values):
// the frontend's bundler erases these imports, so anything that needs a
// runtime value or a Node/firebase-admin type would break the web build.

export type ReportType = "missing_postbox" | "wrong_cypher";
export type ReportStatus = "pending" | "accepted" | "rejected";
export type OsmStatus = "not_started" | "changeset_generated" | "changeset_failed";

/** Body of POST /api/reports/:id/review (and the callable's data, minus reportId). */
export interface ReviewRequestDto {
  decision: "accept" | "reject";
  reviewNote?: string;
  /** A KNOWN_MONARCHS key, null for plain, or omitted to fall back to the reporter's suggestion. */
  finalMonarch?: string | null;
  /** Omitted falls back to the reporter's suggestion; "" explicitly sets none. */
  finalReference?: string;
}

export type ReviewReportResult =
  | { status: "rejected" }
  | {
      status: "accepted";
      osmEditUrl: string;
      osmChangesetPath: string | null;
      rescoredClaims: number;
      affectedUsers: number;
      /** Sum of every claimant's points change (0 for missing_postbox). */
      rescoreTotalDelta: number;
    };

// ── review dashboard API DTOs ───────────────────────────────────────────────
// Timestamps travel as epoch milliseconds (null when absent/unreadable).

export interface ApiErrorDto {
  error: { code: string; message: string };
}

export interface MonarchOptionDto {
  key: string;
  /** Live points value (Remote Config override applied). */
  points: number;
}

export interface SessionDto {
  reviewer: { uid: string; displayName: string | null };
  projectId: string;
  monarchs: MonarchOptionDto[];
  plainPoints: number;
  pointsOverrideActive: boolean;
  maintenanceMode: boolean;
  /** --ignore-maintenance was passed: writes allowed despite maintenance mode. */
  ignoreMaintenance: boolean;
  noteMax: number;
  referenceMax: number;
  rejectPresets: string[];
  /** GOOGLE_MAPS_API_KEY is set, so the map can offer aerial imagery. */
  aerialAvailable: boolean;
  /** Notes for rejecting the rest of a duplicate cluster (see clusters.ts). */
  duplicateNotes: { spot: string; box: string };
  storeReady: boolean;
}

/** GET /api/players?q=: a search hit. */
export interface PlayerHitDto {
  uid: string;
  displayName: string | null;
  matchedBy: "uid" | "invite" | "name";
}

/** One of a player's recent claims. */
export interface PlayerClaimDto {
  id: string;
  dailyDate: string | null;
  points: number | null;
  monarch: string | null;
  postboxId: string | null;
  /** Where the player stood; null when not recorded or removed by retention. */
  lat: number | null;
  lng: number | null;
  offline: boolean;
}

/** GET /api/players/:uid. */
export interface PlayerProfileDto {
  reporter: ReporterContextDto;
  /** null when the player has no user doc. */
  friendsCount: number | null;
  /** Newest first. */
  claims: PlayerClaimDto[];
  claimsTruncated: boolean;
  /** Their problem reports, newest first. */
  reports: ReportSummaryDto[];
}

/** A postbox in the Postboxes view. */
export interface PostboxHitDto {
  id: string;
  monarch: string | null;
  reference: string | null;
  county: string | null;
  lat: number | null;
  lng: number | null;
  removedFromOsm: boolean;
  /** "user_report" for a box added from an accepted report. */
  source: string | null;
}

/** GET /api/postboxes/:id. */
export interface PostboxDetailDto {
  box: PostboxHitDto & { overpassId: number | null; correctedBy: string | null; correctedAtMs: number | null; reportId: string | null };
  claims: {
    total: number;
    truncated: boolean;
    /** The latest claimants, newest first. */
    recent: Array<{ uid: string; displayName: string | null; dailyDate: string | null; points: number | null }>;
  };
  /** Problem reports about this box (or, for a manual box, the one that added it). */
  reports: ReportSummaryDto[];
}

/** GET /api/data-health. */
export interface DataHealthDto {
  generatedAtMs: number;
  unknownCypherBoxes: { rows: PostboxHitDto[]; truncated: boolean };
  unknownCypherClaims: { count: number; truncated: boolean; values: Record<string, number> };
  manualNowInOsm: Array<{ manual: PostboxHitDto; osmId: string; distanceM: number }>;
  prunedButClaimed: Array<{ box: PostboxHitDto; claims: number; lastDailyDate: string | null }>;
}

/** The tunable anti-cheat thresholds (functions/src/_abuseSignals.ts). */
export interface FlagThresholdsDto {
  /** impossible_travel fires at or above this speed (m/min). */
  travelSpeedMPerMin: number;
  /** out_of_window fires above this clock skew (ms). */
  clockSkewMs: number;
  /** coord_cluster fires at this many claims from one rounded spot. */
  coordRepeatCount: number;
  /** repeated_device fires at this many accounts on one device in 24 h. */
  deviceAccountCount: number;
}

/** An anti-cheat flag (moderationFlags/{id}). */
export interface FlagDto {
  id: string;
  uid: string | null;
  claimId: string | null;
  reasons: string[];
  severity: string | null;
  shadow: boolean;
  signals: {
    travelSpeedMPerMin: number | null;
    clockSkewMs: number | null;
    coordRepeatCount: number | null;
    deviceAccountCount: number | null;
    queuedForMs: number | null;
    batchSpeedCv: number | null;
  };
  /** Where the claim was made, when recorded. */
  lat: number | null;
  lng: number | null;
  createdAtMs: number | null;
  reviewed: boolean;
  reviewedBy: string | null;
  action: string | null;
  reviewNote: string | null;
}

/** GET /api/flags. */
export interface FlagsResponseDto {
  /** Newest first. */
  flags: FlagDto[];
  thresholds: FlagThresholdsDto;
  /** Display names by uid. */
  names: Record<string, string | null>;
  listenerUp: boolean;
}

/** GET /api/status: the dashboard's Status view (all read-only). */
export interface OpsStatusDto {
  generatedAtMs: number;
  /** Why the client Remote Config template couldn't be read; its values are then null. */
  clientTemplateError: string | null;
  maintenance: { server: boolean; client: boolean | null };
  scoring: {
    pointsOverrideActive: boolean;
    points: MonarchOptionDto[];
    plainPoints: number;
    claimRadiusMeters: number;
  };
  offline: { killed: boolean; graceHours: number; maxPerDay: number };
  unpacked: {
    year: number;
    availableFrom: string;
    availableUntil: string;
    open: boolean;
    enabledFlag: boolean | null;
    notifyFlag: boolean | null;
    built: { throughDate: string | null; generatedAtMs: number | null; players: number | null; totalClaims: number | null } | null;
    launchPushSent: boolean;
  };
  reports: { listenerUp: boolean; pending: number; reviewedToday: number; oldestPendingMs: number | null };
}

/** Header figures for the queue (GET /api/reports). */
export interface QueueStatsDto {
  /** Reports reviewed since midnight, London time. */
  reviewedToday: number;
  oldestPendingMs: number | null;
}

export interface ReportSummaryDto {
  id: string;
  type: ReportType;
  status: ReportStatus;
  createdAtMs: number | null;
  reporterUid: string;
  reporterName: string | null;
  /** missing_postbox: the reported spot; wrong_cypher: the box's position once resolved. */
  lat: number | null;
  lng: number | null;
  postboxId: string | null;
  currentMonarch: string | null;
  /** false = the reporter chose "not sure" (suggestedMonarch then null). */
  hasSuggestedMonarch: boolean;
  /** A KNOWN_MONARCHS key, or null for plain (when hasSuggestedMonarch). */
  suggestedMonarch: string | null;
  suggestedReference: string | null;
  photoCount: number;
  hasNote: boolean;
  reviewedAtMs: number | null;
  reviewedBy: string | null;
  reviewedByName: string | null;
  reviewNote: string | null;
  finalMonarch: string | null;
  finalReference: string | null;
  osmStatus: OsmStatus | null;
  rescoredClaims: number | null;
  affectedUsers: number | null;
  rescoreTotalDelta: number | null;
  osmUploadedAtMs: number | null;
  osmSkippedAtMs: number | null;
}

export interface PhotoDto {
  index: number;
  exifLat: number | null;
  exifLng: number | null;
  /** Raw EXIF DateTimeOriginal ("YYYY:MM:DD HH:MM:SS", camera-local time). */
  takenAt: string | null;
  /** Metres from the report's anchor (reported spot or the box), when both are known. */
  distanceM: number | null;
  /** Hours between capture and report (approximate: EXIF has no time zone). */
  hoursBeforeReport: number | null;
}

export interface PostboxInfoDto {
  id: string;
  lat: number;
  lng: number;
  monarch: string | null;
  reference: string | null;
  county: string | null;
  overpassId: number | null;
  source: string | null;
  removedFromOsm: boolean;
  correctedBy: string | null;
  correctedAtMs: number | null;
}

export interface ReportDetailDto extends ReportSummaryDto {
  note: string | null;
  photos: PhotoDto[];
  accuracyMeters: number | null;
  overpassId: number | null;
  /** wrong_cypher: the box as stored now (null if it has been deleted). */
  postbox: PostboxInfoDto | null;
  osmEditUrl: string | null;
  osmChangesetPath: string | null;
  osmChangesetId: number | null;
  osmNodeId: number | null;
  osmSkipReason: string | null;
  /** Reviewed long enough ago that the retention sweep removed note + photos. */
  mediaPurged: boolean;
}

export type DuplicateSeverity = "high" | "medium" | "info";

export interface DuplicateFlagDto {
  severity: DuplicateSeverity;
  message: string;
  target?: { kind: "postbox" | "report" | "osm"; id: string };
}

export interface NearbyPostboxDto extends PostboxInfoDto {
  distanceM: number;
}

export interface NearbyReportDto {
  id: string;
  type: ReportType;
  status: ReportStatus;
  lat: number;
  lng: number;
  distanceM: number;
  createdAtMs: number | null;
}

export interface MapContextDto {
  anchor: { lat: number; lng: number; kind: "reported" | "postbox" } | null;
  accuracyMeters: number | null;
  radiusM: number;
  photos: PhotoDto[];
  postboxes: NearbyPostboxDto[];
  reports: NearbyReportDto[];
  flags: DuplicateFlagDto[];
}

export interface ReporterContextDto {
  uid: string;
  displayName: string | null;
  /** Account deleted: the report was anonymised. */
  deletedAccount: boolean;
  /** Auth metadata only, deliberately never email or phone. */
  account: { createdAtMs: number | null; lastSignInMs: number | null; providers: string[]; disabled: boolean } | null;
  stats: { lifetimePoints: number; uniquePostboxesClaimed: number; streak: number; lastClaimDate: string | null } | null;
  trustScore: number;
  trustScoreIsDefault: boolean;
  flags: {
    total: number;
    unreviewed: number;
    bySeverity: Record<string, number>;
    recent: Array<{ id: string; severity: string; reasons: string[]; createdAtMs: number | null; reviewed: boolean }>;
  };
  reports: {
    total: number;
    pending: number;
    accepted: number;
    rejected: number;
    /** accepted / (accepted + rejected), null before any decision. */
    acceptanceRate: number | null;
    recent: Array<{ id: string; type: ReportType; status: ReportStatus; createdAtMs: number | null }>;
  };
  /** wrong_cypher only: the reporter's claims on this box. */
  claimedThisBox: { count: number; lastDailyDate: string | null } | null;
}

export interface ReportContextDto {
  map: MapContextDto;
  reporter: ReporterContextDto;
}

export interface OsmNearbyNodeDto {
  id: number;
  lat: number;
  lon: number;
  tags: Record<string, string>;
  version: number | null;
  timestamp: string | null;
  user: string | null;
  lifecycle: "active" | "disused" | "was";
  distanceM: number;
  /** postbox/{id} that mirrors this node, when we have one. */
  firestoreId: string | null;
}

export interface OsmNearbyDto {
  nodes: OsmNearbyNodeDto[];
  fetchedAtMs: number;
  cached: boolean;
  /** Flags that only live OSM data can raise (e.g. a node we haven't imported). */
  flags: DuplicateFlagDto[];
}

/** Google Street View at a report's spot (missing box: the reported
 *  position; cypher: the box). mapsUrl always opens Google Maps in a tab. */
/** Aerial tiles (Google Map Tiles API, 2D satellite) for the report map. */
export type ImageryDto =
  | { status: "not_configured" }
  | {
      status: "ok";
      /** Leaflet {z}/{x}/{y} template; carries the session and the key. */
      tileUrl: string;
      expiresAtMs: number;
    };

export type StreetViewDto =
  | {
      status: "ok";
      panoId: string;
      /** Where the panorama was taken. */
      lat: number;
      lng: number;
      /** Panorama to the spot. */
      distanceM: number;
      /** Compass heading from the panorama to the spot: the camera faces it. */
      headingDeg: number;
      /** Capture month, "YYYY-MM", when Google gives one. */
      date: string | null;
      copyright: string | null;
      embedUrl: string;
      mapsUrl: string;
    }
  /** No outdoor panorama within radiusM. */
  | { status: "none"; radiusM: number; mapsUrl: string }
  /** The server has no Google Maps key: link only. */
  | { status: "not_configured"; mapsUrl: string };

export interface CypherImpactUserDto {
  uid: string;
  displayName: string | null;
  claims: number;
  delta: number;
  lifetimePointsBefore: number | null;
  lifetimePointsAfter: number | null;
}

export interface CypherImpactDto {
  postboxId: string;
  newMonarch: string | null;
  newPoints: number;
  totalClaims: number;
  claimsToRewrite: number;
  /** Users whose totals change (matches the accept's affectedUsers). */
  affectedUsers: number;
  totalDelta: number;
  deletedAccountClaims: number;
  /** Largest |delta| first, capped. */
  users: CypherImpactUserDto[];
  usersTruncated: boolean;
}

export interface BatchItemResultDto {
  reportId: string;
  ok: boolean;
  code?: string;
  message?: string;
}

export type OsmBatchEntryStatus =
  | "included"
  | "already_applied"
  | "already_on_osm"
  | "node_missing"
  | "fetch_failed"
  | "conflict"
  | "no_target"
  | "merged_into_create";

export interface OsmBatchEntryDto {
  reportId: string;
  action: "create" | "modify" | null;
  /** OSM node id (negative placeholder for a create). */
  nodeId: number | null;
  status: OsmBatchEntryStatus;
  detail?: string;
}

export interface OsmBatchDto {
  osc: string;
  filename: string;
  storagePath: string | null;
  nodeCount: number;
  entries: OsmBatchEntryDto[];
  suggestedComment: string;
}
