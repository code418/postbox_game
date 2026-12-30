# Postbox Game — Roadmap

Working backlog, organised by app release. Current version is `pubspec.yaml`'s
`1.6.2+30` (bumped 28 Nov 2026). App version numbers have run ahead of the
release numbers below: the v1.6 release shipped as app 1.5.3 (the first App
Store build, 454, live since 3 Nov 2026), and app 1.6.x carries the annual recap
and fixes rather than a roadmap release. Each release names a **theme** and a
**ship gate**; items inside it can be re-ordered freely.

**Last reviewed: 2026-12-30** against `master`, the open PRs, the code and
production data. v1.2 to v1.6 are shipped; v1.7 is in flight. Loose ends
from shipped releases are collected under [Open carry-overs](#open-carry-overs).

**Re-planned 2026-12-30** around recruiting players, sharing, and keeping the
ones we have. v1.7 is now about invites and the first week, v1.8 about a weekly
habit, v1.9 about collecting. Features that need a crowd (live leaderboard,
Postbox of the Day, A/B tests, regional push topics) moved to the Backlog.

This file replaces the bulk-created draft PRs `#94`–`#112` (closed once this
lands). Their original bodies are preserved below for diff archaeology.

**Growth (Oct–Nov 2026):** the free launch marketing plan lives in
[`docs/marketing-plan.md`](../marketing-plan.md). As part of it, the invite loop
(invite codes + links, two-way friend add, "Added you"), share cards, the in-app
review prompt, the post-claim notification pre-prompt and growth analytics were
built ahead of the releases below (see **Done**). v1.7 builds on them.

**Annual recap (Nov–Dec 2026):** "Your Postboxes Unpacked" (#197) merged on
11 Nov, shipped in app 1.6.1 and opened on 19 Dec. The v1.8 weekly/monthly recap
should build on its pieces (see that item).

## Status legend

- **In flight** — has an open PR or active branch.
- **Queued** — scoped, not started.
- **Deferred** — useful, not yet scheduled.
- **Speculative** — keep as a sketch; revisit if a clear need appears.
- **Done** — shipped; links to the merged PR.

## Release index

| Version | Theme | Status |
|---|---|---|
| **v1.2** | Intro polish | Done |
| **v1.3** | Platform foundations (EU region + observability) | Done |
| **v1.4** | Trust & safety (GDPR, anti-cheat) | Done |
| **v1.5** | Resilience & offline play | Done |
| **v1.6** | Reach (iOS + Sign in with Apple) | Done |
| **v1.7** | Recruit and activate (invites, first week, Postie avatar) | In flight (6 of 8 items merged) |
| **v1.8** | Weekly habit (recap, Cypher of the Week, challenges) | Queued |
| **v1.9** | Collection (album, badges, streak rewards) | Deferred |
| **v2.0** | Tours, maps and languages | Deferred |
| **Backlog** | Speculative big-rocks | Speculative |

## Open carry-overs

Loose ends from shipped releases. Each is a decision or a small task rather than
a feature, so none of them blocks v1.7. The first three were checked on
2026-12-30, the rest on 2026-12-18.

- **Remote Config server template is missing.** Scoring reads the *server*
  template, which was never published (Cloud Functions logs still said so on
  30 Dec), so it always uses the built-in points. Changing `points_by_monarch`
  in the client template alone would show players a bonus they don't receive.
  Publish the server template, holding every key `functions/src/_config.ts`
  reads, before any points event or Cypher of the Week.
- **Route Mode is hidden from players.** `kill_switch_route_mode` is on for
  everyone except admins. Decide whether to open it up: walking tours and the
  Walker badge depend on it.
- **Unpacked: switch off after 15 January** (from app 1.6.1). The launch is done:
  the final build ran on 19 Dec (22 players, 3,502 claims) and the push went out
  that morning. After 15 Jan 2027, set `unpacked_notify_enabled` and
  `unpacked_enabled` back to false in the client Remote Config template and in
  `remoteconfig.template.json`, so next December's launch is deliberate. Every
  year, check Royal Mail's last posting dates against `unpackedCutoff` (18 Dec)
  and `unpackedLastFirstClass` (21 Dec) in `functions/src/_unpacked.ts`.
- **Wear sign-in on a real watch** (from app 1.6.x). The watch now signs in
  through the legacy Google Sign-In API (`75fb665`, 6 Dec), checked on
  emulators only. Confirm it on a real watch, then watch Crashlytics for the
  `google_sign_in_wear:*` reasons. Don't merge Dependabot #265
  (`play-services-auth` 22.0.0) on its own: the app's direct dependency must
  match the version `google_sign_in_android` resolves.
- **Abuse Phase 2 enforcement** (from v1.4). `SHADOW_MODE` is still `true` in
  `functions/src/abuse.ts`, long after the two-week observation window ended.
  Pull the `moderationFlags` exports, tune the thresholds, then decide whether
  to flip it.
- **Travel-speed hard reject is off** (from v1.5). PR #180 (2026-07-24) made
  it log-only: speeds are still computed, logged as "would-reject" and fed to
  the shadow detector. Re-enable with `TRAVEL_SPEED_ENFORCEMENT=on`. Before
  that, separate the two causes recorded in `functions/src/_travelSpeed.ts`:
  the threshold is below UK rail speeds, and the check compares per account
  rather than per device. The offline scan token, not this check, is what
  stops a replayed outbox, so v1.5's offline guarantees don't depend on it.
- **App Check monitor window never closed** (from v1.5). Only the claim path
  (`startScoring`, `nearbyPostboxes`, `flushOfflineClaims`) enforces. Every
  other callable still runs log-only `monitorAppCheck` (nine modules, which now
  include the invite and Unpacked callables), and the 7-day window is long over. Flip them to `requireAppCheck`, or record why they stay log-only.
  Not verified: console-side enforcement for Firestore/Storage, and the
  denial-rate alert.
- **Off-Play `auto` flavour vs Play Integrity** (from v1.5). `startScoring` now
  enforces App Check, and the sideloaded Android Auto build uses
  `AndroidPlayIntegrityProvider`. Confirm the car's claim button still passes.
  Test a cold car launch too: `ClaimAction.kt` calls `startScoring` through the
  native Functions SDK and installs no App Check provider of its own, so it has
  a token only if the Flutter plugin already activated App Check in the same
  process (not verified at runtime).
- **iOS analytics default** (from v1.4/v1.6). `ios/Runner/Info.plist` has no
  `FIREBASE_ANALYTICS_COLLECTION_ENABLED` key, the iOS mirror of the Android
  manifest flag. The runtime toggle is persisted by the SDK, so the exposure is
  probably limited to first launch. Confirm, then add the key or drop the item.
- **Sign in with Apple follow-ups** (from v1.6):
  - Accounts aren't linked automatically. A second provider on an existing
    email gets a clear message (#285, merged for v1.7).
  - Apple token revocation on deletion is best-effort. Only the native iOS
    flow yields the authorisation code, and revocation needs the provider's
    OAuth code-flow keys in the Firebase console. Confirm those are set.
  - `UserRepository.signOut()` still calls `_googleSignIn.signOut()`
    unconditionally (harmless, but not the provider-agnostic clean-up planned).

---

## v1.2 — Intro polish  (Done)

**Theme**: the small visible UX win that's already on a branch.
**Ship gate**: `flutter analyze` + tests green, intro effects wired into `lib/intro.dart`. ✅ met.

- **Tier 1 intro polish — `flutter_animate`** — ✅ shipped. The `flutter_animate`
  dependency and the three ship-gate effects (postbox `fadeIn` + elasticOut
  `scale`, James `slideX` with `easeOutBack`, Mega Points `shimmer` + confetti)
  landed in `7ea9820`, which **superseded PR #82** (closed, not merged — its
  branch had drifted off master).
- **Entrance-animation follow-up** — ✅ shipped. Extended `flutter_animate`
  entrances to the remaining steps that previously popped in: step-0 title/
  subtitle, the dialogue cards (steps 2–3), the staggered "How it works"
  overview (step 5), and the outro (step 6). Added `test/intro_test.dart`
  smoke test (steps 0→6, `pump`-paced to avoid the infinite-shimmer hang).
  Version bumped to `1.2.0+13`.

> **Postie avatar (PR #113)** was bundled here originally but has been
> moved down to **v1.7**. PR #113 is non-draft and
> ready, but will sit waiting through v1.3 to v1.6. **Risk**: long-lived
> branch accumulates merge conflicts (especially against `leaderboard_screen.dart`, `friends_screen.dart`, `user_profile_page.dart`,
> `startScoring.ts`, `_leaderboardUtils.ts`). Mitigation: rebase #113
> onto `master` whenever any of those files changes.

---

## v1.3 — Platform foundations  (Done)

**Theme**: reduce UK latency and stand up the observability needed to spot regressions, so v1.4's harder changes ship safely.
**Ship gate**: UK round-trip on `nearbyPostboxes` < 150 ms p50; Crashlytics dashboard shows the new custom keys; Performance traces visible for the 6 trace names below.

> **Status**: shipped — merged to `master` as `1.3.2+16`. The region migration is
> deployed (`eur3`); the two observability items below (Performance traces;
> Crashlytics custom keys + non-fatals) are implemented and building green (live-
> dashboard confirmation pending a production release). The Android Gradle 8.14 /
> AGP 8.11.1 bump shipped alongside; Flutter Built-in Kotlin is not yet viable here
> (its bundled Kotlin 2.0.0 can't read our deps' 2.2.0 metadata), so the "app
> applies KGP" deprecation warning remains by design. The Remote Config game-balance
> item moved to **v1.4**.

### Migrate Firebase services us-central1 → europe-west2  (was #112-adjacent / new plan)

The app serves UK users exclusively but every Firebase service is US-hosted.
Each callable makes several Firestore reads from `us-central1`, so a UK
round-trip is ~250–400 ms today. Target: ~50–120 ms.

**Critical caveat**: moving only Functions while Firestore stays in `nam5`
will *worsen* end-to-end latency. Functions and Firestore must move together.

| Service | From | To |
|---|---|---|
| Cloud Functions (all 8) | us-central1 | europe-west2 |
| Firestore `(default)` database | nam5 | eur3 |
| Default Storage bucket | US | europe-west2 |
| Auth / FCM / App Check / Analytics | n/a (global) | unchanged |

**Migration order (sequence is load-bearing)**

1. **Pre-flight**: a managed export/import bucket must be **co-located with the database**, and you change locations mid-migration, so you need **two** buckets. Create a **US** bucket for exporting out of `nam5` (`gcloud storage buckets create gs://the-postbox-game-backup-us --location=us`) and an **EU** bucket for importing into `eur3` (`gcloud storage buckets create gs://the-postbox-game-backup-eu --location=europe-west2`). Pre-migration backup → US bucket: `gcloud firestore export gs://the-postbox-game-backup-us/pre-migration-$(date +%F)`. Tag the repo, freeze deploys.
2. **Region-pin Cloud Functions** (code change, no deploy yet):
   - v2 callables (`nearbyPostboxes`, `startScoring`, `updateDisplayName`, `registerFcmToken`, `userClaimHistory`, `submitReport`, `reviewReport`, `routePostboxes`): add `{ region: "europe-west2" }` to `onCall` options.
   - v2 scheduler (`newDayScoreboard`): add `region: "europe-west2"` alongside `schedule` + `timeZone`.
   - v1 triggers (`onFriendAdded`, `onUserCreated`): wrap with `functionsV1.region("europe-west2")`.
3. **Firestore database move (disruptive — Path A recommended)**:
   1. Maintenance mode via the existing `maintenance_mode` Remote Config flag (per `b721caa`); client renders "we'll be right back".
   2. Final export → **US** bucket: `gcloud firestore export gs://the-postbox-game-backup-us/final-$(date +%F-%H%M)`; note the printed `outputUriPrefix`.
   3. Baseline counts on the frozen `nam5` data: `cd functions && npm run verify-migration -- snapshot --out pre-nam5.json`.
   4. Copy the final export US→EU (eur3 can only import from an EU bucket): `gcloud storage cp -r gs://the-postbox-game-backup-us/final-… gs://the-postbox-game-backup-eu/final-…`.
   5. Delete `(default)` (delete protection is already `DISABLED`).
   6. `gcloud firestore databases create --location=eur3 --database='(default)'`.
   7. Re-deploy `firestore.rules` and `firestore.indexes.json`; wait for the 5 composite indexes to finish (`gcloud firestore indexes composite list`) before reopening traffic.
   8. `gcloud firestore import gs://the-postbox-game-backup-eu/final-…` (from the **EU** bucket).
   9. Verify counts match: `npm run verify-migration -- snapshot --out post-eur3.json && npm run verify-migration -- compare pre-nam5.json post-eur3.json` (exit 0 = safe). Covers `postbox`, `claims`, `users`, `leaderboards`, `fcmTokens`, `reports`, `reportQuotas` + nested groups.
   - Path B (named DB in `eur3`, dual-write, switch reads, retire `(default)`) is the fallback if Path A downtime is unacceptable; **avoid** unless forced, since every `admin.firestore()` call would need to target the non-default DB.
4. **Deploy new functions**: `firebase deploy --only functions` *creates* europe-west2 copies; **decline** the prompt to delete the orphaned us-central1 copies — keep the 8 callables live for old installs. But the 3 event-driven functions (`onUserCreated`, `onFriendAdded`, `newDayScoreboard`) fire automatically and would double-run from both regions, so delete only those old copies: `firebase functions:delete onUserCreated onFriendAdded newDayScoreboard --region us-central1`. Verify all **11** healthy in `europe-west2` and that no us-central1 `newDayScoreboard` scheduler job remains.
5. **Pin Flutter client** to europe-west2 via a single helper `lib/firebase_functions_eu.dart` exposing an `appFunctions` getter (`instanceFor(region: 'europe-west2')`). Done in PR #159: all 11 call sites swapped (`nearby`, `claim_quiz_sheet`, `wear` ×2, `route` ×2, `reports`, `admin`, `user_repository`, `claim_history_screen`, `notification_service`), guarded by `test/firebase_functions_region_test.dart`. Bump the app version. Keep both regions live until us-central1 invocations drop to zero in Cloud Logging.
6. **Storage bucket** (do last): create `the-postbox-game-eu` in `europe-west2`, regen SDK config via FlutterFire CLI, migrate the existing objects with `gsutil -m cp -r` (the default bucket holds `report_photos/` and `osm_changesets/`).
7. **Decommission us-central1 functions** once Cloud Logging shows zero invocations for one release cycle: `firebase functions:delete <name> --region us-central1` for each.

**Risks & mitigations**

- Export/import data loss → two backups (pre + final); keep `(default)` in `nam5` until import is verified.
- Index rebuild lag in `eur3` → wait for indexes before re-enabling traffic.
- Old app installs hitting us-central1 → keep us-central1 functions live for one release cycle; force-upgrade nag below a min version.
- `onFriendAdded` v1 trigger is tied to the database location — verify friend-add notifications still fire after the move.
- Cloud Scheduler double-firing → confirm us-central1 `newDayScoreboard` job is deleted to avoid double scoreboard rollover.

**Verification**

- **Latency**: from a UK device, time `nearbyPostboxes` round-trip before vs after — expect ~250–400 ms → ~50–120 ms. Land Performance traces (next item) **first** so this is measurable.
- **Functional smoke test**: sign-up (`onUserCreated`), claim (`startScoring` + leaderboard updates), add a friend (`onFriendAdded`), manually invoke `newDayScoreboard` to confirm rollover.
- **Tests**: `cd functions && npm test` + `flutter test` both green.
- **Logs**: Cloud Logging shows invocations only in `europe-west2` after the deprecation window.

**Rollback**: delete the new `(default)`, re-create in `nam5`, import the pre-migration backup **from the US bucket** (`gs://the-postbox-game-backup-us/pre-migration-…`), re-deploy us-central1 functions from the freeze tag, leave the Flutter client unshipped (or revert the `instanceFor` change), ship a hotfix.

### Performance Monitoring custom traces  (was #105)

Performance SDK is already pulled in. Land **before** the region migration so the latency win is measurable.

| Trace | Attributes | Scope |
|------|------------|-------|
| `callable.nearbyPostboxes` | `resultsCount`, `radius` | `lib/nearby.dart` |
| `callable.startScoring` | `monarch`, `outcome` | `lib/claim.dart` |
| `map.tileLoad` | `zoom` | `lib/widgets/postbox_map.dart` |
| `friends.load` | `count` | `lib/friends_screen.dart` |
| `leaderboard.render` | `period`, `rowCount` | `lib/leaderboard_screen.dart` |
| `intro.onboarding` | `variant` | `lib/intro.dart` |

- Helper `lib/services/perf_service.dart` with `traceAsync<T>(name, attrs, fn)`.
- Trace-name constants in a single file to prevent typo fragmentation.
- Keep total trace count below 100 for free tier.
- Alerts: p95 latency regression > 50 % on `callable.startScoring`.

### Crashlytics custom keys + non-fatal logging  (was #98)

Crashlytics is already configured. Add structured context and promote handled
exceptions in key flows to non-fatals.

- Custom keys: `auth_state` (`anon|email|google`), `active_tab`, `last_claim_id`, `last_monarch`, `remote_config_fetch_ts`, `has_location_permission`.
- Non-fatals on: `UserRepository.signIn*` catches, `nearbyPostboxes` / `startScoring` callable failures, `FlutterCompass` stream errors, leaderboard snapshot errors, App Check token fetch failures.
- Helper `lib/services/crashlytics_helper.dart` with `setContext` (length-guarded) and `recordHandled(error, stack, { reason })` (always `fatal: false`).
- Centralise tab changes in `home.dart` to set `active_tab` once.
- Route all callable wrappers through a helper that logs on failure and rethrows.
- Privacy: never log emails, display names, or exact coordinates as custom keys.
- Rate-limit noisy non-fatals (drop after first per session for expected network flakes).

---

## v1.4 — Trust & safety  (Done)

**Theme**: harden the platform now that we can see what's happening (v1.3 observability).
**Ship gate**: account-deletion flow tested end-to-end in staging; impossible-travel detector in shadow mode logging flags but not blocking; Remote Config drives `claim_radius_meters` and `points_by_monarch` end-to-end (client + Cloud Functions) with the safety bounds enforced; telemetry disclosure live with analytics on by default and a working opt-out (DebugView goes silent when the Settings → Privacy toggle is switched off); `exportMyData` returns a complete bundle in staging; `dataRetentionSweep` executed once in staging with logged strip/delete counts.

> **Status**: shipped — merged to `master` as `1.4.0+18` (PR #170), with the
> Remote Config template reconciled against live in `8c0cca1`. All four
> workstreams landed (Remote Config balance, GDPR deletion, shadow-mode abuse,
> and the GDPR compliance finish below). Two roadmap divergences, both
> deliberate: (1) GDPR uses a **self-contained `onUserDeleted` function, not the
> Delete-User-Data extension** (the extension can only delete, not anonymise
> claims, which would break leaderboard integrity); (2) abuse
> **enforcement/voiding stays deferred (Phase 2)** — the ship gate requires
> shadow mode, so `SHADOW_MODE` remains `true`. Remote Config was scoped to the
> ship-gate pair only (no `quiz_required_streak`, other constants left
> hard-coded).

> **Carried forward**: (a) the abuse **Phase 2 enforcement** decision — after
> the two-week shadow-mode observation window, tune thresholds from the flag
> exports and decide whether to flip `SHADOW_MODE`; (b) the iOS side of the
> telemetry work (`FIREBASE_ANALYTICS_COLLECTION_ENABLED` in `Info.plist`), which
> was on the v1.6 iOS checklist. Both are still open as of 2026-11-09: see
> [Open carry-overs](#open-carry-overs).

> **App Check enforcement split across v1.5 and v1.6**: server-side enforcement
> is a prerequisite of v1.5 offline play; the iOS `AppleProvider` half lands
> with the v1.6 iOS build.

### Remote Config for game balance and copy  (was #107, moved from v1.3)

> ✅ Implemented (ship-gate pair only). Client: `RemoteConfigService.claimRadiusMeters`
> + `pointsForCipher`/`pointsByMonarch` (bounds-checked, defaults = constants), force-refetch
> on login. Backend: `functions/src/_config.ts` (`getServerTemplate` + 5-min cache, never
> throws) wired into `startScoring` + `_recomputeScores`. Fallback constants stay canonical
> (guarded by `test/cross_language_sync_test.dart`). Other tunables + `quiz_required_streak`
> intentionally out of scope.

The Remote Config *infrastructure* (typed `RemoteConfigService`, fetch lifecycle,
push updates, kill switches, `maintenance_mode`) already shipped in v1.3. What
remains is the game-balance tuning layer: centralise tunable values so balance,
reminder copy, and James cadence change without a client release. Both client
and Cloud Functions read Remote Config.

- Initial params: `claim_radius_meters` (30), `points_by_monarch` (JSON), `james_idle_min/max_seconds`, `daily_reminder_hour_local`, `nearby_radius_meters`, `quiz_required_streak`.
- Client: extend `lib/remote_config_service.dart` with typed getters for the params above (fetch-and-activate is already wired at app start, min 1 h prod / 0 debug); add a force-refetch on login.
- Backend: new `_config.ts` admin fetch with 5 min in-memory cache; `_getPoints.ts` honours a `points_by_monarch` override with the hard-coded fallback; `startScoring` reads `claim_radius_meters`.
- Already shipped (v1.3 and earlier): the `RemoteConfigService` wrapper + admin debug screen, `b721caa` (`maintenance_mode`/`message` template), `1caca74` (Analytics user properties for audience targeting).
- Rollout: ship client first with defaults equal to current code, then backend, then tune via console.
- Risk: stale client cache hides a bad value — force refetch on login. Cost drift if `points_by_monarch` mis-set — sanity-check rejecting values outside `[1, 50]`.

### GDPR "Delete User Data" Firebase Extension  (was #99)

> ✅ Implemented as a **self-contained `onUserDeleted` v1 Auth trigger** (europe-west2)
> + `functions/src/_accountDeletion.ts`, NOT the extension (the extension can't anonymise
> claims). Anonymises claims/reports (strips PII incl. the new `deviceIdHash`), hard-deletes
> user docs + `report_photos/` (and future-proof `claims-photos/` via
> `storagePrefixesForUser`), audit counter at `deletions/{day}`. Flutter re-auth + `User.delete()`
> in `lib/user_repository.dart`, Settings "Delete account" UI. Helpers unit-tested; full-flow
> e2e is the staging pass below.

Install the official extension. Configure paths:

- Firestore: `users/{UID}`, `fcmTokens/{UID}`, `recaps/{UID}/periods/{DOC}`.
- Storage: `claims-photos/{UID}/`, `report_photos/{UID}/`.
- RTDB (if presence ships later): `/status/{UID}`.
- **Claims must not be hard-deleted** — anonymise via an `onUserDeleted` Auth trigger that rewrites the user's claims to `{ uid: "deleted", displayName: "Deleted user" }` before the extension fan-out, to preserve leaderboard integrity.

In-app:

- "Delete my account" button in Settings with confirmation + re-auth (Firebase requires recent sign-in for `User.delete()`).
- Call `FirebaseAuth.instance.currentUser!.delete()` — extension + function fan-out does the rest.
- Audit trail: keep the extension's default log; add `deletions/{YYYY-MM-DD}` doc with counts for internal visibility.

Test in staging first: create a user with claims, photos, friends; delete; assert no residuals.

### Abuse detection (impossible-travel and claim anomalies)  (was #112)

> ✅ Implemented in **shadow mode** (`SHADOW_MODE = true`, stays that way per the ship gate).
> All four signals now fire: impossible-travel, out-of-window, coord-cluster, and the new
> **repeated-device** signal (`repeatedDeviceSignal` + `evaluateClaimSignals` in
> `_abuseSignals.ts`, wired in `onClaimCreated`; client sends a stable per-install
> `deviceIdHash` via `lib/services/device_id_service.dart`; composite index added). Flags →
> `moderationFlags`, trust decay → `trustScores`, admin review UI `admin_abuse_screen.dart`.
> Enforcement / claim-voiding remains the deferred **Phase 2** below.

`startScoring` already has a travel-speed anti-spoof check. Extend to:

- **Impossible travel**: two claims < N minutes apart separated by distance requiring > 200 km/h (start with 180 km/h / 50 m/s).
- **Repeated device ID hash on different accounts**: same hash claims across ≥ 3 accounts in 24 h.
- **Clustered claims in identical coordinates**: same lat/lng to 6 dp repeated across sessions.
- **Out-of-window claims**: location server-timestamp delta vs. client timestamp > 2 min.

Data:

- `claims/{id}` gains `deviceIdHash`, `clientTsMs`, `travelSpeed`.
- `moderation/flags/{flagId}` = `{ uid, reason, severity, claimId?, createdAt, reviewed, action? }`.
- `users/{uid}.trustScore` (server-only) decays with flags, recovers with time.

Implementation:

- Firestore trigger `onClaimCreated` (or inline in `startScoring`) computes signals against the user's previous claim — haversine for distance, `(now - prevTs)` for speed.
- Writes a flag doc on threshold breach + Crashlytics non-fatal for internal visibility.
- Phase 2: when `trustScore < threshold`, require step-up verification (reCAPTCHA via App Check).

Admin UI: mirror `lib/admin/admin_reports_screen.dart` as `lib/admin/admin_abuse_screen.dart`; existing rollback path in `_recomputeScores.ts` handles voiding claims.

Shadow mode first — log flags, no user-facing effect — for 2 weeks; tune thresholds from Firestore exports. False-positive guard: require **two** signals (e.g. impossible travel AND repeated device hash) before any action.

### GDPR compliance finish (consent, DSAR export, retention)  (new)

> ✅ Implemented. Closes the four blockers a full GDPR review (2026-07-17) found
> after the deletion work shipped: no consent/transparency surface, no
> self-serve right-of-access, no retention limits, and a partial report
> anonymisation. Also fixed the dependency skew that broke Dart test loading
> (`firebase_core_platform_interface` ^8.0.0 + `fake_cloud_firestore` 4.2.0).

- **Telemetry disclosure + opt-outs (analytics ON by default)**: all three
  streams (analytics, Crashlytics, Performance) run under legitimate interest,
  on by default. The final intro step (new users) and the one-time `ConsentGate`
  prompt in `lib/consent_screen.dart` (existing installs) disclose this with a
  pre-enabled analytics switch; Settings → Privacy has opt-out toggles for all
  three, persisted in `lib/consent_preferences.dart` (SharedPreferences,
  pre-login-safe) and applied by `applyStoredTelemetryPreferences()` at every
  cold start. The `firebase_analytics_collection_enabled=false` manifest flag is
  kept so opted-out users never leak events before the runtime toggle applies.
  **Product decision 2026-07-17**: analytics was briefly opt-in per ICO guidance
  and deliberately switched to opt-out — a known residual compliance risk
  (ICO/PECR treat analytics as consent-requiring), accepted for now.
- **Privacy policy**: single source `assets/legal/privacy_policy.md`, rendered
  in-app by `lib/legal/privacy_policy_screen.dart` (no markdown dep) and mirrored
  at `web/privacy-policy.html` (hosted at `/privacy-policy`, for the Play
  listing); `test/privacy_policy_sync_test.dart` pins the two against each other.
  Content now discloses the device token, anti-abuse records, retention
  schedule, and in-app rights surfaces.
- **DSAR export (Art. 15/20)**: `exportMyData` callable returns a JSON bundle of
  every per-user store (mirrors `_accountDeletion.ts`'s authoritative list, incl.
  moderation flags and the Auth record); Settings → Privacy → "Download my data"
  shares it as a file via `share_plus`. Claims capped at 20k newest with a
  truncation flag (10 MB callable limit).
- **Retention (Art. 5(1)(e))**: `functions/src/dataRetention.ts` nightly sweep
  (03:30 London) — strips `CLAIM_PII_FIELDS` off claims after 90 days
  (watermark-paged, never rescans), purges report photos/notes 30 days after
  review (Storage blobs + doc fields), deletes `moderationFlags` after 180 days.
  Sweep chosen over Firestore TTL deliberately (backfill needed either way,
  compliance-evidence logs, unit-testable).
- **Erasure gap closed**: `anonymiseReportsForUser` now strips
  `REPORT_PII_FIELDS` (note + photos incl. EXIF GPS and uid-bearing storage
  paths); report `lat`/`lng` kept for pending-review integrity (documented).
- **Hygiene**: `audit_*` exports gitignored and evicted from the repo root;
  `audit_user_claims.js` defaults to `./audit_exports`; `startScoring.ts`'s
  deviceIdHash comment corrected (random install token, not a hardware hash).

Risk: the first sweep night backfills history in bounded pages (~6k docs/night)
— watch the `pagesRemaining` log until the backlog drains. iOS
(`FirebaseAnalyticsCollectionEnabled`) is a v1.6 checklist item.

---

## v1.5 — Resilience & offline play  (Done)

> **Shipped**: PR #179 merged 2026-07-23 as `1.5.0+20`, followed by `1.5.1+21`
> (Android 16 target) and `1.5.3`. The backend is deployed: `flushOfflineClaims`
> is live in `europe-west2`, and no `us-central1` copies of any function remain
> (checked 2026-11-09). The Android Auto drive-by bug below is fixed: `ClaimAction.kt` pins
> `europe-west2`, and `test/firebase_functions_region_test.dart` now scans `.kt`
> sources too. Phase 4 was never built, as the gate intended. One post-ship
> change: PR #180 (2026-07-24) made the travel-speed hard reject log-only. That
> change and the unclosed App Check monitor window are under
> [Open carry-overs](#open-carry-overs).
>
> **Original status note**: implemented on branch `feat/v1.5-resilience-offline` (`1.5.0+20`) —
> App Check server-side enforcement + offline Phases 1–3 + the drive-by fixes.
> Phase 4 stays unbuilt per the gate below. Implementation divergences, all
> deliberate: (1) the claim-history cached-read chip was dropped — History is
> callable-backed (`userClaimHistory`), so Firestore's cache never serves it;
> Leaderboard + Friends carry the chip. (2) `enforceAppCheck` is on for the
> claim path (`startScoring`, `nearbyPostboxes`, `flushOfflineClaims`); every
> other callable runs log-only monitorAppCheck for the 7-day window rather
> than in-code rejection. (3) The offline capture token is the scanId itself
> (HMAC, Secret Manager) exactly as sketched; blind capture without a scan
> token (Phase 4) therefore stays impossible by construction. Deploy sequence
> (indexes → eventTime backfill → functions → TTL policy → RC keys → secret)
> is in the PR body.

**Theme**: reach the *place* the game is actually played. The claim loop is a chain of
live callable round-trips, and players hunt postboxes on foot — lanes, parks, villages —
which is exactly where reception fails. Make the flow degrade gracefully on a bad link,
then work without one. Split ahead of the iOS release (v1.6) because it fixes a bug that
is losing real players real claims today, and because it needs no App Store review cycle
to reach anyone.

**Ship gate**: `startScoring` and `nearbyPostboxes` enforce App Check with a denial rate
< 1 %; a claim whose response is dropped mid-flight is never lost (the player sees their
points, not an empty state); a claim captured with no signal settles correctly on
reconnect, including across a London midnight rollover, without disturbing any other
player's leaderboard.

> **Cut from the back if it runs long.** Phase 1 alone fixes the lost-claim bug and
> carries most of the user value; Phase 4 is explicitly conditional and may never be
> built. Phases 2–3 are the offline feature proper.

### App Check enforcement — server side  (was #96, moved from v1.4)

**Hard prerequisite for everything below**, because offline claiming makes `startScoring`
accept client-supplied timestamps. An endpoint that trusts a client clock *without*
attestation is strictly worse than today’s. The iOS `AppleProvider` half of this item
moves to v1.6 with the iOS build.

**Verified against master**: `enforceAppCheck` appears nowhere in `functions/src` — App
Check is activated on the client but **no callable enforces it**, so it currently buys
nothing. Setting `enforceAppCheck: true` on `startScoring` and `nearbyPostboxes` is one
options object per function on `firebase-functions` v2 and is the highest-leverage
anti-abuse control available.

1. `AndroidDebugProvider` for dev — token committed to developer machines, not the repo.
2. Firebase Console: enforce on Cloud Functions, Firestore, Storage, RTDB.
3. Functions code: every callable rejects with `failed-precondition` if `context.app` absent (defence-in-depth on top of platform enforcement). Wrap in `functions/src/_appCheck.ts`.
4. Cloud Monitoring alert on App Check denial rate spikes.
5. **Off-Play `auto` flavour**: it ships `AndroidPlayIntegrityProvider`, which expects Play distribution. Confirm what Play Integrity actually returns for a sideloaded build *before* flipping enforcement, or the Android Auto build locks itself out.

Roll out in **monitor** mode for 7 days, then **enforce** if denial rate < 1 %. Keep a
break-glass env var to temporarily disable explicit `context.app` checks during provider
outages.

⚠️ **Consequence for v1.6**: once enforcement is on, an iOS build with no `AppleProvider`
is rejected by every callable. Wiring it stops being a hardening task and becomes a
blocker on the iOS app functioning at all.

### Offline play  (new)

The claim loop is a chain of live callable round-trips. There is no offline story at
all today: no connectivity detection (the app infers "offline" from
`FirebaseFunctionsException.code == 'unavailable'` at three call sites), no timeouts,
no retries, no local cache. Make the flow degrade gracefully on a bad link, then work
without one. Imported from branch `docs/roadmap-offline`; its three code findings were
re-verified against current `master`.

#### Why this is more than a nice-to-have

Two concrete failures exist today:

1. **A player can lose a claim they earned.** The claim *write* is idempotent
   (deterministic doc ID `claims/{uid}_{box}_{day}`), but the *response* is not. If
   the response is dropped, the retry hits the "already claimed today" fast-path in
   `startScoring` and the client renders an empty state — no points, no confetti. The
   claim landed; the player never sees it.
2. **A player in a notspot cannot play at all.** Every step needs signal.

Three findings from tracing the flow shape the whole design:

- **The quiz is 100 % client-side.** `startScoring` accepts only `{lat, lng, clientTsMs}`
  and never sees the answer — `quiz_helpers.dart` builds the options from the `monarch`
  values `nearbyPostboxes` already returned, and `claim_quiz_sheet.dart` grades locally.
  The quiz is flavour, not an authorisation gate, so it is no obstacle to offline play.
- **`startScoring` derives *which* boxes you claimed from position alone** — it runs
  `lookupPostboxes(lat, lng, 30)` and claims every unclaimed box in range. So a claim
  can be represented as *"I stood here, then"* and adjudicated later exactly as it
  would have been live.
- **The travel-speed check would reject a flushed queue.** `enforceTravelSpeedLimit`
  compares `Date.now()` against the previous claim's *server* timestamp, and
  `_travelSpeed.ts` floors elapsed time at 1 second. Flushing sequentially computes
  `speed = 60 × distance`, so any two queued boxes more than ~32 m apart hard-reject
  the second. This must be fixed before anything can be flushed.

#### The security problem, and the design that answers it

Today's travel-speed check is not really an anti-spoof control — the server has always
trusted client-supplied lat/lng, so a GPS spoofer already wins. What it actually is, is
a **serialisation tax**: farming 300 boxes across a city forces a script to space its
calls out in real wall-clock time.

A naive offline claim deletes that tax. Because the claim ID is `{uid}_{box}_{day}`, an
attacker can save the outbox JSON, add 86,400,000 ms to every capture time, and
resubmit tomorrow — same boxes, full points, from an armchair, forever. The travel-speed
chain validates perfectly, because a uniformly-shifted trace has identical implied speeds.

**The fix is a server-issued offline capture token.** On any successful online call the
server issues an HMAC-signed token `{uid, issuedAtMs, exp, budget, nonce}` (secret in
Secret Manager). Every offline capture carries it, and at flush the server enforces
`capturedAtMs >= token.issuedAtMs`, `capturedAtMs <= serverNow`, and single-use nonce
consumption against `budget`. Both bounds are server-attested, so the whole offline
timeline must fit inside a wall-clock window the server actually observed — you cannot
submit an 8-hour synthesised walk five minutes after going offline. That restores the
serialisation tax, which is the property that matters.

Chaining capture times is a *consistency* control, not a security control. The token is
what does the work.

#### Prerequisites (both nearly free)

- **`enforceAppCheck: true` on `startScoring` and `nearbyPostboxes`** — covered by the
  App Check item above, which is in this same release. Nothing here ships until it does:
  an endpoint accepting client-supplied timestamps without attestation is strictly worse
  than today's. (iOS `AppleProvider` now lands in this release too, with the iOS work.)
- **`allow read: if false` on `/postbox`.** `firestore.rules:10` currently lets any signed-in
  user read every postbox `geopoint`, and **no Dart or Kotlin code reads that collection**
  — everything goes through the callables. So the fuzzy compass is presently a UI
  convention, not a security property. Closing the rule costs nothing and makes the
  on-device cache below a deliberate, bounded exposure rather than a formality.

#### Phase 1 — Survive a flaky link

Ships alone and fixes the lost-claim bug. The common real failure is *"one bar, request
hangs, I lose my quiz sheet and have to walk back and rescan"* — not "no signal all walk".
Most of the user value is here.

- **`attempts/{attemptId}` idempotency doc** — `{uid, status, result, expiresAt}`.
  Transaction at the top of the handler: `done` → return the stored result verbatim;
  `in_progress` → throw `aborted`; else create. One doc read by ID, no index. Beats a
  `claims`-query approach, which would double-credit across a midnight boundary and
  cannot represent a *zero-claim* attempt (`found: false` / `allClaimedToday` write no
  claim doc — exactly the responses worth replaying). Firestore native TTL on `expiresAt`.
- **Callable timeouts + jittered retry** on `unavailable` / `deadline-exceeded`, added at
  the `appFunctions` chokepoint (`lib/firebase_functions_eu.dart`). **Must land after the
  attempts doc** — a shorter timeout *increases* the rate of "the server may or may not
  have processed this", so retry without idempotency is retrying a non-idempotent write
  against an uncertain outcome.
- **Stop destroying sheet state.** `claim_quiz_sheet.dart` calls `_cancel()` on every
  network failure, tearing the sheet down; the claim path strands the user mid-quiz behind
  a SnackBar. Add a `networkError` stage with a Retry that preserves the scan + quiz state.
- **`Geolocator.getLastKnownPosition()` fallback** when the 30 s fix times out — currently
  never used anywhere in the app.
- **Connectivity service** (`connectivity_plus`) exposing a `ValueListenable<bool>`; an
  `OfflineBanner` cloned from `maintenance_banner.dart` and mounted beside it in `home.dart`.
  More Postman James offline lines — there is currently exactly one (`errorOffline`).
- **Cached reads** — Firestore persistence is *already on by default* on Android/iOS, so the
  work is `Source.cache` fallbacks and `isFromCache` staleness chips on History /
  Leaderboard / Friends, not "enabling persistence".

#### Phase 2 — A backend that can accept a claim made in the past

Server-only; nothing user-visible ships here.

- **Extract `_claimCore.ts`** — the scoring write path lifted out of `startScoring`, which
  becomes a thin live wrapper. Single source of truth, in the spirit of `_routePlanner.ts`.
- **Add `eventTime`; don't redefine `timestamp`.** `timestamp` stays the immutable
  server-write time (audit trail; `abuse.ts` reads it). `eventTime` is when the user was
  physically there. Travel-speed orders by `eventTime`.
  ⚠️ **Deploy hazard**: Firestore *excludes documents missing the `orderBy` field*. Every
  existing claim lacks `eventTime`, so the neighbour query returns empty for every user and
  `enforceTravelSpeedLimit` **silently no-ops for the entire user base** until each user's
  first post-deploy claim. A backfill (`eventTime = timestamp`, reusing the
  `WRITE_BATCH_SIZE = 400` pattern in `_recomputeScores.ts`) must land **before** the query
  switches over.
- **Two-sided neighbour travel-speed check.** A claim at time `t` must be plausible against
  both the nearest stored claim *before* `t` and the nearest *after* it. One-sided ("reject
  anything older than your newest claim") permanently strands a legitimate claim: capture
  t1 and t2 offline → flush t1 → network dies → make a live claim at T → retry t2 where
  t2 < T → rejected forever. Two-sided *inserts* into the timeline instead, and catches
  backdating a capture to just before a known-distant live claim.
  - **Process batch items sequentially, not `Promise.allSettled`** — earlier items must be
    visible to later items' neighbour queries. The `allSettled` reflex in `startScoring` is
    the trap; used across items, the chain isn't validated at all.
  - Don't change `checkTravelSpeed`'s signature — a substantial pinned suite depends on it.
  - The 1 s floor becomes dangerous with client times (an NTP resync mid-outbox yields a
    zero delta, and a 40 m gap reads as 2400 m/min — spuriously rejecting an honest user).
    Reject non-monotonic sequences server-side, **and** derive `capturedAtMs` client-side
    from a monotonic anchor (`Stopwatch` elapsed + wall clock at flush).
- **Offline capture token** — issue on `nearbyPostboxes` / app start, verify at flush.
- **Fix the uniqueness query.** It currently asks for claims with `dailyDate < today`, which
  for a backdated claim misses a *later* claim on the same box and **double-counts a unique
  postbox**. Replace with a `.count()` on `(userid, postboxes)`; the existing 3-field index
  covers the prefix.
- **`lookupPostboxes` needs a `today?` parameter** — it calls `getTodayLondon()` internally
  and derives `claimedToday` from it, so adjudicating a backdated claim computes the
  response against the wrong day.
- **`streakFromClaimDays(days, today)`** — a new pure helper. `computeNewStreak` is
  forward-only and cannot handle out-of-order days: a live claim on Wed landing *before* a
  Tue-dated flush resets the streak to 1, with no forward-only repair. Flush path only; the
  live path keeps the cheap incremental version. This is what turns a late flush into a
  **saved streak** — the moment that makes the feature feel good.
- **`flushOfflineClaims` callable**, sharing `_claimCore`. Must **re-check maintenance mode
  server-side** — `MaintenanceGuard` is client-only, so an offline user can queue during
  maintenance and flush into a mid-migration server.
- **New shadow abuse signals**: `queuedForMs`, `batchSize` / `batchSpanMs`, and **speed
  variance across the batch** (a synthesised trace has near-constant implied speed; a human
  doing a postbox round stops, waits, gets a coffee). Derive the `offline` flag server-side
  from which handler ran — never from client payload, or it becomes a self-declared
  exemption from a security signal. Don't exempt offline claims from `outOfWindowSignal`;
  re-point it at a `flushClientTsMs` so it still catches a tampered device clock, which is
  precisely the attack this phase opens.
- **Remote Config**: `kill_switch_offline_claims`, `offline_claim_grace_hours` (~36),
  `max_offline_claims_per_day`. Builds on the game-balance Remote Config layer shipped in v1.4.

**Backdating needs no per-day leaderboard archive.** With `updateUserLeaderboards` still
called with the **real** today, its weekly/monthly range queries pick up a backdated claim
automatically while its exact `dailyDate == today` daily query correctly excludes it; and
`maxDailyFromClaims` already buckets by `dailyDate`. Claims, lifetime, county, weekly,
monthly, `maxDailyPoints`, unique count and streak all get credited. Only a *closed* daily
board doesn't — and no UI can display one.

⚠️ **The landmine**: never pass a backdated `today` to `updateUserLeaderboards`. It would
see a `periodKey` mismatch, set `existing = []`, and `tx.set(..., { merge: false })` —
**wiping the daily leaderboard for every player**, stamped with yesterday's key. Silent
cross-user data loss. Deserves a dedicated test.

#### Phase 3 — Offline claiming, warm path

The high-value, low-risk half.

- Cache the last `nearbyPostboxes` payload — it contains **no coordinates** (`applyUserClaims`
  strips them), so this leaks nothing — alongside a server-issued, position-bound,
  short-lived `scanId`. An offline claim requires `scanId` + freshness + proximity to the
  scan position.
- **`scanId` *is* the offline capture token, for free** — the server has already told this
  user a box is here, so the abuse delta is small.
- Full quiz preserved: same options, same grading, same feel. This is the "signal died
  mid-claim" rescue, and it is the case that actually happens.
- `claim_outbox.dart` (queue as JSON in `shared_preferences`) + `outbox_sync.dart` (flush on
  connectivity-restored / app-resume / manual "Send now", reconciling results honestly into
  the UI and James).

#### Phase 4 — Blind capture and offline discovery  (Not built; parked)

> Phases 1–3 shipped, and no evidence has been recorded that the warm path
> misses real use, so this stays parked. Promote it only on evidence, as below.

**Explicitly gated on evidence.** This phase carries most of the attack surface and the
least payoff: no quiz, no feedback at the box, and it is what forces postbox coordinates
onto the device. **Ship Phases 1–3, measure, and only build this if the warm path
demonstrably fails to cover real usage.** If Phases 1–3 land well, the right outcome may be
to drop it and move the pieces to Backlog.

If it does go ahead, it ships behind `kill_switch_offline_claims`, with a low daily cap and
gated on `trustScores`:

- **Blind capture ("post it later")** — the player stands at a box and taps; the app banks
  `{position, capturedAtMs, token}`. The server adjudicates on flush and reports back.
  Requires zero postbox data on device.
- **Offline discovery** — a `prefetchArea` callable (bounded radius, hard cap on boxes,
  rate-limited via the transactional-counter pattern in `reports.ts`), an app-private
  `postbox_cache.dart`, and a `local_scan.dart` mirroring `lookupPostboxes` on-device
  (geohash cell + neighbours, distance filter, 16-wind compass) against `_geo.ts`'s
  `setPrecision`. Dart's `latlong2` won't agree with `geolib` to the metre, so keep the
  local radius slightly permissive (~35 m) and let the server remain the judge on flush.
- **Product guardrail**: the offline UI stays the fuzzy compass and scan. The cache is an
  implementation detail reproducing the existing experience offline; it must never become a
  map-of-all-pins surface. That — not the rules file — is what preserves the game.

#### Deliberately cut

- **A pre-midnight "you have unposted claims" notification.** It fires precisely when the
  user has no signal and therefore cannot act, converting a silent loss into an announced,
  unavoidable one. Strictly worse than saying nothing.
- **A per-day leaderboard archive.** Unnecessary — see the backdating note above.

#### Drive-by bug found while tracing the claim path  (fix in this release)

`android/app/src/auto/kotlin/com/code418/postbox_game/car/ClaimAction.kt` calls
`FirebaseFunctions.getInstance()` with **no region**, so it targets `us-central1` while
every function deploys to `europe-west2` (`_region.ts`). The CI guard
`test/firebase_functions_region_test.dart` only scans `lib/`, so Kotlin call sites are
invisible to it — **the Android Auto claim button may simply not work**. Confirm against
the live deployment, pin the region, and extend the guard test to cover Kotlin sources.

#### Known test breakage (decide deliberately, don't discover in CI)

- `test/cross_language_sync_test.dart` reads `functions/src/startScoring.ts` and regexes
  `CLAIM_RADIUS_METERS`. Moving that constant into `_claimCore.ts` fails the anchor
  assertion hard — and a re-export doesn't match the regex either. Keep the literal
  declaration in `startScoring.ts`, or update the test's path.
- `test.index.ts` imports `dailyClaimPatch` from the `startScoring` module, and pins
  `checkTravelSpeed`'s signature.
- Extend the `updateUserLeaderboards` mock-Firestore suite with the "a backdated `today`
  must not clobber the daily board" case — highest-value new test in the project.

---

## v1.6 — Reach (iOS)  (Done)

**Theme**: open the door to users outside the Android-phone + Wear OS + Android Auto
funnel. Second half of the old combined v1.5; nothing here shares work with the offline
release except App Check, whose server-side half lands in v1.5.

**Ship gate**: signed iOS build available on TestFlight; Sign in with Apple works
end-to-end on iOS including account deletion with token revocation; iOS `AppleProvider`
registered and passing against the App Check enforcement switched on in v1.5. ✅ met,
and exceeded: the app went past TestFlight to the App Store.

> **Shipped**: live on the App Store since **3 Nov 2026**
> (`https://apps.apple.com/gb/app/the-postbox-game/id6819213888`, build 454,
> version 1.5.3), iPhone-only. Work landed in PRs #199 (new Apple team + signed
> TestFlight builds from the `build-ios` CI job), #201 (launch image + icon),
> #202 (Sign in with Apple), #203 (web App Check via reCAPTCHA Enterprise), #205
> (App Store submission kit), and #217 (backing up "Data Not Used to Track You"
> in the binary after the first submission was rejected under 5.1.2(i)). iOS push
> delivery and foreground banners were fixed in `a31b8ed`. Divergences from the
> plan below, both deliberate: (1) Sign in with Apple **and** Google popup sign-in
> are offered on iOS, Android **and the web**, not iOS-only, so the Apple Services
> ID and its return URL are in scope; (2) Mac Catalyst was skipped, and the
> build is iPhone-only (`TARGETED_DEVICE_FAMILY = 1`) so no iPad review was
> needed. Still open: the account-linking policy, the iOS analytics plist key,
> and confirming Apple token revocation. See
> [Open carry-overs](#open-carry-overs).

### iOS support  (new)

> ✅ Shipped. Signing, TestFlight upload and App Store release all run from the
> `build-ios` job (manual signing, team `M24Q4KZ737`, profile
> `Postbox Game App Store`). `Info.plist` usage strings are present. App Store
> Connect listing copy lives in `fastlane/metadata/ios/`, the screenshots in
> `screenshots/marketing/appstore/`, and the App Privacy / review checklist in
> `docs/app-store-submission.md`. `AppleAppAttestProvider` is wired. The
> `FIREBASE_ANALYTICS_COLLECTION_ENABLED` key was **not** added (carry-over).

**Already done** (since this item was first written): `ios/Podfile` exists and
`pod install` resolves the Firebase 12.x pods against a minimum iOS of 15.0;
a `build-ios` job on `macos-latest` in `.github/workflows/main.yml` builds
`Runner.app` green with `flutter build ios --release --no-codesign`. The
`pubspec.yaml` `default-flavor: phone` applies to iOS too, so the project
carries matching `Debug/Profile/Release-phone` configs and a shared
`phone.xcscheme`.

Remaining work:

- **Signing + TestFlight** — the blocker. Needs the $99/yr Apple Developer account; a commented sketch of the signed-IPA + `apple-actions` steps already sits in the `build-ios` job.
- Verify `Info.plist` permissions: `NSLocationWhenInUseUsageDescription`, `NSLocationAlwaysAndWhenInUseUsageDescription`, `NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription` (last two already present per CLAUDE.md).
- Add `FirebaseAnalyticsCollectionEnabled = false` to `Info.plist` — the iOS half of the v1.4 telemetry opt-out (mirrors the Android manifest flag so opted-out users never leak events before the runtime toggle applies).
- Wire `AppleProvider` (`DeviceCheck` / `AppAttest`) for App Check (see the App Check item below — v1.5 already switched enforcement on, so this gates the build working at all).
- App Store Connect listing: name, screenshots, age rating, privacy nutrition labels (matching what the GDPR work in v1.4 implements — reuse the Play Data Safety declaration as the source of truth).
- Mac Catalyst evaluation — `firebase_options.dart` already has a macOS config; trivial scope or skip.

Smoke-test gates: login (email + Google), nearby scan, claim quiz, report submission with photo, route mode end-to-end. Wear/Android Auto are not relevant on iOS.

Backend risk: callable region pinning (v1.3, done) and App Check enforcement (v1.5, server side) both touch iOS — wire `AppleProvider` before the first TestFlight build.

### Sign in with Apple  (new)

> ✅ Shipped in PR #202, with no new dependency, as planned:
> `signInWithProvider(AppleAuthProvider())` on iOS and Android, and
> `signInWithPopup` on the web. `deleteAccount()` has an `apple.com` branch that
> re-authenticates and calls `revokeTokenWithAuthorizationCode` (best-effort:
> only the native iOS flow yields the code). Diverged from the recommendation
> below: the button is shown on Android and the web too. **Not done**: the
> account-linking policy and the provider-agnostic `signOut()`. Both are under
> [Open carry-overs](#open-carry-overs).

**Not optional.** App Store Review Guideline 4.8 requires an equivalent
privacy-preserving login wherever a third-party social login is offered, so the
existing Google button makes Sign in with Apple a hard gate on the iOS binary.
Scoped to Apple only — Microsoft and Facebook are a separate Backlog item so
neither can hold up the release.

- **No new dependency**: `firebase_auth` already exposes `AppleAuthProvider`; use `signInWithProvider(AppleAuthProvider())`, which routes through native `ASAuthorization` on iOS. Avoids adding `sign_in_with_apple`.
- **Setup**: enable the Apple provider in the Firebase console, add the *Sign in with Apple* capability to the `Runner` target, and register a Services ID + return URL only if the button is also offered on Android/web (see below).
- **Android/web scope — decide explicitly.** On non-Apple platforms this falls back to a web OAuth flow that needs the Services ID and offers users nothing Google doesn't already. Recommendation: gate the button on `Platform.isIOS || Platform.isMacOS` and leave Android on Google/email, which also keeps the Services ID out of scope.
- **The name is returned exactly once.** Apple sends the user's full name only on the *first* authorisation and never again; if it isn't captured and written on that first callback, `displayName` is null forever and no re-install recovers it. Must be persisted at sign-in time and reconciled with the `onUserCreated` function, which currently populates `users/{uid}.displayName` from the Auth record.
- **Hide My Email** yields a `@privaterelay.appleid.com` address. Harmless today (friend lookup is UID-only, and the DSAR/erasure paths key on uid), but the Backlog "Trigger Email" item would need Apple's relay-domain registration to reach those users.
- **`deleteAccount()` must grow an `apple.com` branch** (`lib/user_repository.dart:157`), which today re-authenticates only `password` and `google.com` users — anything else falls through to a bare `user.delete()` and throws `requires-recent-login`.
- **Token revocation is an App Store requirement**, not a nicety: apps offering Sign in with Apple must revoke the token on account deletion. Capture the authorisation code at sign-in and call `revokeTokenWithAuthorizationCode` inside the delete flow, before `user.delete()`. Missing this is a review rejection and a GDPR gap. Guideline 5.1.1(v) (in-app account deletion) is already satisfied by the v1.4 work.
- **Account linking**: a second provider on an email that already exists throws `account-exists-with-different-credential`. Two providers made this rare; three makes it routine. Decide the policy — auto-link after re-auth with the original provider, or a clear "you already signed up with X" message — and implement it once rather than per-provider.
- **Provider-agnostic clean-up**: `signOut()` unconditionally calls `_googleSignIn.signOut()`. Generalise it as part of this work rather than adding a second special case.
- **Out of scope**: `lib/wear/wear_login_screen.dart` stays Google-only (Wear is Android-only, so 4.8 doesn't apply).
- **UI**: Apple's Human Interface Guidelines require the button be no less prominent than other sign-in options, and mandate their supplied wordmark/styling. `lib/login/login_form.dart:147` currently renders `GoogleLoginButton` alone.

Tests: extend the `firebase_auth_mocks` suite to cover the new re-auth branch and the linking-collision path.

### App Check — iOS provider  (remainder of #96; server half in v1.5)

> ✅ Shipped. `AppleAppAttestProvider` is activated in `lib/main.dart`, and the
> App Attest entitlement is in `ios/Runner/Runner.entitlements`. The web got
> `ReCaptchaEnterpriseProvider` in the same push (PR #203).

Activate `AppleProvider` (`DeviceCheck` / `AppAttest`) and register the app in the
Firebase console. **Not optional and not last**: v1.5 turns on `enforceAppCheck` for the
callables, so until this is wired the iOS build cannot successfully call `startScoring`,
`nearbyPostboxes`, or anything else. Do it before the first TestFlight build, not after.

---

## v1.7 — Recruit and activate  (In flight)

> **Status (2026-12-30)**: six of the eight items are merged (#285 to #290) but
> not yet released or deployed. **#113** (Postie avatars) is ready once it has
> been checked on a real account; **#249** (postbox links) is a draft until it
> has been tested on devices. January is the biggest recruitment window in the
> marketing plan, so release the merged items first rather than waiting for
> those two.

**Theme**: give every player an easy moment to bring someone in, and get the people who arrive through their first week.

**Why now** (production data, 30 Dec 2026):

- 22 players have ever claimed; 10 claimed in December. One of them earned about 44 % of December's points.
- 8 of the 22 stopped at six boxes or fewer, and none of those 8 claimed in December.
- One referral has been recorded since the invite loop shipped in October.

**Ship gate**: eight weeks after release: 20 weekly claimers; 10 new accounts from accepted invites; half of new players making a third claim within 7 days. These are starting guesses, as counts because percentages of daily users mean little at this size. All three can be read from Firestore (`claims`, `referrals`), so analytics opt-outs don't skew them. Count one scan as one claim, since a single scan can take several boxes.

### Releasing the merged items

1. Try them on real devices: tap a real notification on Android and iPhone with
   the app closed, in the background and open; and install from the Play Store
   through an invite link (an internal testing track will do).
2. Release the Android and iOS apps.
3. **Only then `firebase deploy --only functions`.** The first-week push has no
   flag, so it starts at the first 11:00 after any functions deploy from
   `master`, and older app versions have no switch for it. If functions must go
   out sooner, add a flag first.
4. In the Firebase console, build the two funnels (marketing plan §5) and check
   that `third_claim` arrives. `first_claim` counts from before this release are
   too high: it was logged again daily for a player re-claiming a single box.

### Invite prompt at good moments  (#289, merged)

> Built for the claim sheet. The recap gets one when it ships (v1.8).

The invite link was only offered on the Friends tab. Offer "Invite a friend" on the claim success sheet after a rare find or a streak milestone, and on the v1.8 recap once it exists.

- Sends the player's own invite link through the share sheet (`buildInviteMessage`), so accepting adds both as friends.
- **Keep it separate from the share card.** The card is public, so it carries the generic `/get` link; the invite is a private message to someone the player knows.
- Put it inline on the sheet, not in a dialog: `_afterClaimProfile` already allows at most one dialog per claim (notifications, then rating).
- Log it as `share` with content type `invite` and a source, so the Friends tab and the claim sheet can be told apart.

### First-week nudges  (#288, merged)

> Built: `firstWeekNudge` (11:00 daily) and the guide's two lines. Deploy the
> functions only after the app release (see above).

- After the first claim, the guide says what to do next: the next cypher to look for, and that tomorrow starts a streak.
- One push on day 2 and one on day 5 for new players who haven't claimed again, then stop. Give them a switch in Settings, and never send one on the same day as the streak reminder.
- Pushes only reach players who allowed notifications, which the app asks after a first claim. Someone who signs up and never claims can only be helped in the app: a first-scan nudge after sign-in.

### Notification taps open the right screen  (#287, merged)

> Built. Challenges add their own target when they ship.

Nothing handled a tapped notification, so every push opened the default tab. Send a destination with each push and route it: friend and overtake pushes to Friends or the leaderboard, streak and first-week pushes to Claim, a challenge to that challenge. Cover a cold start as well as a backgrounded app, and hold the destination until sign-in, as invite links do.

### Invite codes that survive install  (#290, merged)

> Built. Only a real install from the Play Store can prove it: check on an internal testing track.

The invite page already puts the code in the Play Store link's `referrer`, but the Android app never read it. Read it once on first launch, so a new player gets the "Add as a friend?" prompt without tapping the link again. Feed it into the existing `PendingInviteStore`. iPhone has no equivalent: there the player taps the link again or types the code.

### Postbox links  (#249)

A public page per postbox, links into the claim flow, and an opt-in QR code on share cards. It gives people without the app something worth opening. Constraints and deploy order are under [Open drafts](#open-drafts-and-exploration-no-release-commitment). Test end to end on a real Android phone and iPhone first.

### Clear message for an existing email  (#285, merged; from v1.6)

> Built: phone, registration and watch. Automatic linking is still out.

Signing in with a second provider on an email that already has an account fails with `account-exists-with-different-credential`, which nothing handled. Say plainly that the email already uses another sign-in method and ask the player to use that one. Automatic linking can wait.

### Basic funnel  (#286, merged; part of #95)

> Built: `third_claim`. The funnels themselves are set up once in the console (marketing plan §5).

Check that the existing events show, in the Firebase console: install → `sign_up` → `first_claim` → third claim, plus `invite_link_opened` → `invite_accepted`. The third claim needs a new event. No BigQuery.

### Postie avatar creator + surface across app  (was #113, originally v1.2)

Ready to merge once the pre-merge list below is done. A face on the leaderboards
and friend cards gives a new player something of their own from day one.
Finish redrawing the parts before the app release: changing one later changes the
face of every player who picked it.

- Settings → **Your postie** lets players build a Postman James-style avatar from swappable parts (skin, head, hair, eyes, nose, facial hair, hat, glasses, background).
- Saved config persists to `users/{uid}.avatar` and renders on friends list, both leaderboard tabs, user profile header, settings header. Falls back to initials when no avatar is set.
- Cloud Functions (`startScoring`, `updateDisplayName`, `newDayScoreboard`) embed the avatar map into leaderboard entries so the global tab renders avatars without an N+1 user-doc read.
- Firestore rules let a user write only their own `avatar` map, with known slot keys and short part ids.
- Each part is its own SVG in `assets/avatar/`, an AI-made template to be redrawn by hand (see the README there).

Pre-merge:

1. (Done 30 Dec 2026) Rebase #113 onto `master` and fix the review findings.
2. Run the manual checklist: Settings → Your postie → cycle parts → Save → confirm avatar shows in Friends list, both Leaderboard tabs, Profile header. Re-open creator → confirm saved state loads. Claim a postbox → confirm new leaderboard entry carries the avatar.
3. `firebase deploy --only firestore:rules,functions`.
4. Merge.

Long-tail follow-ups (do as separate PRs after avatars land):

- Avatar unlock tiles tied to v1.9 streak rewards (e.g. a "Centurion" hat at 100-day streaks).
- Avatar appears in the BigQuery export (Backlog) as a cohort dimension (no PII — just style choices).

---

## v1.8 — Weekly habit  (Queued)

**Theme**: a reason to come back each week, with something to share or a friend to bring each time.

**Ship gate**: weekly claimers still growing eight weeks after release; at least 5 players claim the bonus cypher in a typical week; at least 5 challenges finished, one of them with a player who joined through it. Reset the numbers when v1.7's results are in.

### Weekly and monthly recap  (was #111)

Sunday 18:00 London scheduled function. For each user with ≥1 claim that week (see below for the rest): aggregate claims, compute rank delta vs. previous week, pick a James line keyed by the most interesting stat ("A record week, squire!"). Mirror monthly on the 1st.

Data: `recaps/{uid}/periods/{YYYY-WW}` and `recaps/{uid}/periods/{YYYY-MM}` = `{claims, uniquePostboxes, rarestMonarch, topFriend, rankDelta, generatedAt}`. Idempotent — skip if recap doc already exists.

> **Build on #197**, "Your Postboxes Unpacked" (merged 11 Nov, app 1.6.1): the
> annual recap's story cards (`lib/unpacked/`), its share image
> (`unpacked_share_card.dart`) and the one-pass `UnpackedAccumulator` in
> `functions/src/_unpacked.ts`. Reuse them rather than building alongside. Keep
> its rule that stats come from the stored claim points, never re-scored, so a
> recap always agrees with the leaderboards.

**Players who claimed nothing that week** get a short version instead of silence: what their friends found and which cypher scores a bonus next week. These are the players most in need of a reason to come back. Stop after two quiet weeks in a row, so it never becomes nagging.

Client: `lib/recap_screen.dart` full-bleed scroll narrated by James. The share button reuses the existing share cards, with the generic `/get` link. Badge dot on home tab for unread recaps. Batch writes in chunks of 400. Backfill-safe — on first run, only generate the current week forward.

### Cypher of the Week  (new, replaces Postbox of the Day)

One cypher scores a bonus all week, announced on Monday with an opt-in push and a banner. Players anywhere in the UK can take part, which one chosen box can't offer.

- Favour cyphers most players can find: not `EVIIIR` (143 mapped boxes) as a regular pick. Save the rare ones for events such as "Coronation week".
- Store the bonus apart from the base points on each claim (`bonusReason`). An accepted cypher correction re-scores claims at the current points, so a bonus folded into `points` would be lost or misapplied.
- The app and the server must agree on the week's cypher. **Blocked on the Remote Config server template** (see [Open carry-overs](#open-carry-overs)) if it is driven from there.

### Friend challenges  (was #101)

Players challenge friends to short contests ("First to 5 EVIIR boxes this week"). Winner gets a cosmetic badge. No real-world wagering.

Data: `challenges/{id}` with `{fromUid, toUid, type, target, goalValue, startAt, endAt, status, fromProgress, toProgress, winnerUid?, createdAt}`. Append-only `challenges/{id}/events/{eventId}` for audit. Badge appended to `users/{uid}.badges[]`.

Types: `first_to_n_rare`, `most_claims`, `longest_streak`, and a cooperative `together` ("20 boxes between us this week"). One player earns about 44 % of December's points, so a head-to-head against them is no contest; the cooperative type gives everyone else a reason to play.

**Challenge someone who hasn't joined yet.** A challenge can go out as an invite link. Accepting the invite adds the friend and starts the challenge, so every challenge can also recruit. Carry it on the invite code (see "Growth" in `CLAUDE.md`), never a UID.

Callables: `createChallenge` (validates friendship, window ≤ 7 days), `acceptChallenge`, `declineChallenge`, `cancelChallenge` (pre-acceptance only).

Progress: Firestore trigger `onClaimCreated` updates active challenges. FCM on invite/accept/overtake/completion using existing `_notifications.ts`. Cap concurrent active challenges per user at 3.

### Block / mute  (new)

Players can remove a friend and ignore an "Added you" suggestion, but can't stop
someone re-adding or challenging them. Ship this with friend challenges, not after.

- A blocked list of UIDs. Don't put it on `users/{uid}`, which every signed-in player can read: keep it in an owner-only document.
- If a player is on the caller's blocked list, they can't appear in friends queries (server-side filter in `friends_screen.dart`) and can't initiate a challenge.
- "Block" action in the friend-card overflow menu and on `user_profile_page.dart`.
- "Blocked users" list in Settings to unblock.

The server must honour the block in `acceptInvite`, `createChallenge` and friend pushes (and in the activity feed, if that Backlog item is ever built).

---

## v1.9 — Collection  (Deferred)

**Theme**: turn the claim loop into a collection loop. Most players today see a
points number; few have a sense of *which* cyphers they've seen or what's
left to discover. The data is all there; the surface isn't.

**Ship gate**: a player who's claimed at least three different cyphers can
see their progress as a visible 9-tile "collection" on the home tab; at least
half of the week's claimers open it in the first month.

### Postbox encyclopedia / collection album  (new)

A "passport" of the nine royal cyphers, each shown as a tile that locks until
first claim. Tap a cypher → detail page with photos (user's own if claim
photos ever ship), monarch portrait/lore, count claimed, rarest reference
(`ref` field) claimed, map of personal claim locations for that cypher.

Data already available — no new collections:

- `monarch` per claim is already stored.
- `royal_cypher:wikidata` is in OSM but not currently imported — extend `functions/import_postboxes.js` to capture `wikidata` and surface deep links to the Wikipedia article for each cypher (single read for an Encyclopedia page, no per-postbox call).
- `users/{uid}/countyStats/{slug}` already powers the heatmap and can join into the encyclopedia.

New surface:

- `lib/encyclopedia_screen.dart` — 9-tile grid with locked silhouettes.
- Per-cypher detail uses `MonarchInfo` for label/colour/era, joins to `claims` filtered by `monarch` for personal stats.
- Hook the encyclopedia into the bottom-sheet on `claim.dart` when a new cypher is unlocked ("Welcome to the EVIIR club, squire").

Implementation hint: reuse `_FuzzyCompassPainter` to draw a per-cypher "this is where you've found these" mini-map (without exact coords — sectors only, same privacy rule as Nearby).

Unlocking a new cypher is a natural share moment: offer the existing share card there.

### Achievements & badges system  (new)

Persistent rewards across claims to give long-term play a shape beyond the
daily leaderboard. CLAUDE.md already lists "achievements/badges" as a
suggested engagement feature; concrete proposal:

Initial badges (~12):

- **First steps** — first claim; first 10; first 50; first 500.
- **Collector** — claim ≥ 1 of each of 5 / 7 / 9 cyphers.
- **Rare bird** — claim an `EVIIIR` or `CIIIR`.
- **Counties** — claim in 5 / 25 / 50 distinct counties (already tracked via `users/{uid}/countyStats/{slug}`).
- **Streak keeper** — 7-day, 30-day, 100-day, 365-day streaks (`streak_service.dart` already exists).
- **Walker** — total accumulated distance through Route Mode ≥ 10 km / 50 km / 100 km. Only once Route Mode is switched on for players (see [Open carry-overs](#open-carry-overs)).
- **Recruiter** — a friend you invited makes a claim. Cosmetic only: never points, which would reward fake accounts. Needs a yes on the marketing plan's open decision 3.

Data:

- `users/{uid}.badges[]` (array of `{id, awardedAt}`).
- `users/{uid}/badgeProgress/{badgeId}` — server-side progress counters for badges that aren't single-event awards.
- `badgeDefinitions/{id}` — server-readable definitions, loadable from Remote Config so new badges ship without a client release.

Implementation:

- New `functions/src/_badges.ts` pure helpers (`evaluateBadgesForClaim(prevStats, newClaim)` returning a list of newly-earned badge ids). Reuse the `_recomputeScores.ts` re-aggregation pattern so badges survive cypher corrections.
- `startScoring` calls the evaluator; new badges trigger a James line via the existing FCM social-notification path and an in-app toast on next foreground.
- New `lib/badges_screen.dart` + a compact "trophy shelf" widget on `user_profile_page.dart`.

Risk: badge inflation — keep the initial set small (~12), tune via Remote Config before adding more.

### Streak rewards  (new)

`streak_service.dart` + `_streakUtils.ts` already track daily streaks; nothing
rewards them today.

- 7 days → +1 point bonus on the next claim (modest).
- 30 days → unlock a James line set ("monthly regular" tier).
- 100 days → unlock a "Centurion" badge + a hat tile in the avatar creator.
- 365 days → unlock a "Year-rounder" badge + Postman James says your name (uses display name).

Implementation: backend-only. `_streakUtils.computeNewStreak` already returns
the new streak; pipe through a `_streakRewards.ts` pure helper that returns
`{ bonusPoints, unlocks }` and let `startScoring` apply both. Avatar unlocks
write to `users/{uid}.avatarUnlocks` (set), read by the avatar creator.

---

## v2.0 — Tours, maps and languages  (Deferred)

**Theme**: more to do and more languages, once there are enough players to use them.

**Ship gate**: at least one curated tour completed by 10 players; for localisation, at least one non-English locale ships and is selectable in Settings, with no hardcoded user-facing strings left in `lib/` per the CI lint below.

### Pre-built heritage walking tours  (new)

Extend Route Mode with **curated tours** ("Bath's Victorian boxes",
"Marylebone Monarchs", "Edinburgh New Town round"). The Route Mode
infrastructure (`_routePlanner.ts`, corridor / orienteering, `routePostboxes`
callable) already handles the planning maths — this just adds saved
itineraries.

Data:

- `tours/{slug}` = `{ title, region, descriptionMd, startGeopoint, paceDefault, estDurationMins, postboxIds: string[], coverImagePath?, curator }`.
- `tourCompletions/{uid}/{slug}` — per-user "started / completed" flag with progress.
- Tours are curated initially; later, an admin tool (mirror of `admin_reports_screen.dart`) can promote a user-submitted route.

Client:

- New tab in `destination_picker_screen.dart`: "Pick a tour" alongside the existing map/search picker. Selecting a tour locks the corridor settings to the tour's recommended values.
- `live_route_screen.dart` shows tour progress ("3 / 7 boxes claimed") in a header.

Rollout: ship with 3 curated tours covering a small, dense, walkable city (Bath / Cambridge / York). Soft-launch behind `feature_tours_enabled` Remote Config.

Blocked on Route Mode being switched on for players (see [Open carry-overs](#open-carry-overs)).

### Map filters and postbox detail-on-tap  (new)

The map (`lib/widgets/postbox_map.dart` / `lib/county_heatmap.dart`) currently
shows POI icons but tapping doesn't open a meaningful detail. Add:

- **Filters bar**: toggle cyphers on/off, "show only unclaimed" / "show only claimed" / "all". Persist in `app_preferences.dart`.
- **Postbox tap → bottom sheet**: monarch + cypher reference, when *anyone* last claimed it (date only, no UID), distance + "walk here" CTA that fires Route Mode with this postbox as the destination.
- **Personal pin colour**: a small dot overlay on POI icons for "you've claimed this one", reusing the user's `mapColor` setting.

No backend changes — `nearbyPostboxes` already returns enough metadata for the bottom sheet (modulo the "last-claimed date" which is a small `claims` aggregation per box; cache in a `postboxStats/{id}` doc, refreshed by a Firestore-triggered function on claim writes to avoid scan-time cost).

### Localisation infrastructure  (new)

Currently English-only and a UK-centric game. The British Isles' minority and regional languages are on-brand and a strong differentiator — leaning into them also flatters the heritage angle (Victorian boxes, monarch eras) more than a generic French / German launch would.

**Candidate locales** (in rough order of cultural fit + translator availability):

| BCP 47 | Language | Notes |
|---|---|---|
| `cy` | Welsh | Statutory bilingual signage across Wales; high translator availability. |
| `gd` | Scottish Gaelic | ~57k speakers, strong heritage angle. Official status in Scotland. |
| `ga` | Irish | Official in Ireland; opens up RoI postbox coverage if the game ever crosses the border. Note that NI doesn't have An Post boxes but the diaspora overlap is real. |
| `sco` | Scots | Lowland Scots (Wikipedia-scale community; sister language to English). Cheap to localise because the vocabulary overlap is high; the personality shift on James lines alone is worth it. |
| `kw` | Cornish | Revived language, small but active community. Cornish postboxes are iconic in their own right. |
| `gv` | Manx | Optional stretch — IoM has Manx-bilingual signage; tiny speaker base but symbolic. |

Launch tier ≈ `cy` + `gd` + `sco` (highest fit, English-adjacent translation cost is low). Second tier `ga` + `kw`. `gv` and any further additions on demand.

Steps (the `flutter-setup-localization` skill summarises this):

1. `flutter_localizations` + `intl` dependencies; `generate: true` in `pubspec.yaml`; `l10n.yaml` config.
2. Extract every hardcoded user-facing string from `lib/` into ARB files. `james_messages.dart` (399 lines) is the long pole — keep its keys stable; translate the values.
3. Add Settings → "Language" picker. Default to `Platform.localeName` with English fallback; show the user the *autonym* (e.g. "Cymraeg", "Gàidhlig", "Gaeilge", "Scots", "Kernewek", "Gaelg") next to the English name in the picker.
4. Translate `james_messages.dart` to the launch tier first; English variants stay authoritative as the canonical source for any new strings.
5. Long-run: Lokalise / Crowdin pipeline so translators don't touch the repo. `sco` may need an in-house pass since few CAT tools cover it.

Risk: every future PR must add ARB entries; enforce via a CI lint that fails on hardcoded user-facing strings (`flutter_lints` doesn't catch this by default — write a small `analyzer_plugin` or grep step).

Backlog idea (depends on this): regionally-flavoured James — a Welsh James for `cy`, a Scottish James for `gd`, a "wee blether" Scots James for `sco`, an Irish James for `ga` — complete with the existing voice-line plan (Backlog).

---

## Backlog — Speculative big-rocks

No release commitment yet. Promote into a versioned release when there's a clear product reason.

### Firebase Hosting + App Links / Universal Links  (was #102)

> **Partly done (Oct 2026, growth work)**: Hosting serves `web/invite.html` and
> `web/get.html`, and both `/.well-known/assetlinks.json` and
> `apple-app-site-association` go out with JSON content-type headers. `app_links`
> handles `https://the-postbox-game.web.app/invite/{CODE}` and
> `postboxgame://invite/{CODE}`. The iOS Associated Domains entitlement shipped
> in build 454. What remains is the surfaces below (`/claim`, `/u`,
> `/challenge`) and server-rendered OG tags.

Dynamic Links is deprecated and removed. Replace with Hosting-served deep-link landing pages and the required Android `assetlinks.json` / Apple AASA files.

Initial surfaces: `/claim/{claimId}`, `/u/{uid}`, `/challenge/{id}`. New `hosting/` directory with `firebase.json` hosting section, simple landing, `/.well-known/assetlinks.json`, `/.well-known/apple-app-site-association` (served as `application/json`). Cloud Functions rewrites render server-side HTML with OG tags and a JS attempt to open the app via intent URI.

Flutter uses `app_links` package. Android: `android:autoVerify="true"` intent filter for the Hosting domain; `assetlinks.json` contains the app's signing cert SHA-256 (debug and release certs differ — serve both). iOS: Associated Domains capability `applinks:postbox.example`.

### Postman James voice lines  (was #103)

Optional voiced layer. Short MP3/OGG lines hosted in Cloud Storage, downloaded lazily, on-device LRU cache (30 MB max).

Asset pipeline: each line has an id (`idle_rain_01`); recorded by a voice artist, normalised -16 LUFS, exported OGG Opus 24 kbps (~20 KB/line); stored at `james-audio/{locale}/{lineId}.ogg`. `james-audio/{locale}/index.json` lists `{lineId: {path, durationMs, hash}}`. Remote Config `james_audio_index_url_{locale}` points at the index (versioned).

`lib/services/james_audio_service.dart` fetches the index on login, plays via `just_audio` when `JamesController` shows a line with an `audioId`. Extend `lib/james_messages.dart` entries with optional `audioId`. Fall back silently to text-only.

Settings toggle "James speaks aloud" (default OFF). Respect device silent mode. Pre-warm only on Wi-Fi; respect data-saver. Accessibility: never replace text with audio alone.

### Realtime Database presence for online friends  (was #108)

Small "online now" dot on friend cards and profile. RTDB `onDisconnect` is a better fit than Firestore for cost and latency.

New RTDB in the same region as Firestore (e.g. `europe-west1` once v1.3 lands). `PresenceService` writes `/status/{uid}` = `{state: "online"|"background"|"offline", lastChanged: ServerValue.TIMESTAMP}` on sign-in and registers `onDisconnect().set({state:"offline"})`. App lifecycle drives transitions.

Mirror to Firestore on transitions via an RTDB-triggered Cloud Function (`functions/src/presence.ts`) at `users/{uid}.presence` for non-listening contexts. Friends screen subscribes directly to `/status/{friendUid}` refs in a batched listener.

Gate behind `feature_presence_enabled`. Privacy: hide presence if the user toggles "invisible mode".

### Claim photos with moderation  (was #109)

Photo attached to a claim ("postbox selfie"). Private by default; moderated before display.

Storage layout: `claims-photos/{uid}/{claimId}/original.jpg` (user-write, user-read), `thumb.jpg` (created by function). Storage rule caps at 5 MB.

`onClaimPhotoUploaded` Storage trigger runs Cloud Vision `SafeSearchDetection`; if adult/violence/racy > LIKELY, delete both objects and write `moderation/flags/...`; otherwise generate a 512 px thumb and mark the claim `photoReady: true`. Cost-aware alternative: ML Kit on-device pre-check before upload.

Client: `image_picker` + `flutter_image_compress` (≤ 1280 px, JPEG q80). Retry-safe uploader with resume. Per-user 500-photo quota.

Friends-visible mode is out of scope. Photos stay private.

### Transactional email via "Trigger Email" extension  (was #110)

Install the `firebase/firestore-send-email` extension; watches `mail/{autoId}` = `{to, template:{name, data}, delivery?}`. Templates at `mailTemplates/{name}` (Handlebars).

Email types: `friend_added`, `weekly_recap`, `challenge_invite`, `account_deleted`. Cloud Functions hooks: extend `onFriendAdded` (already FCM-driven) to also write a mail doc when `user.emailNotifications.friendAdded !== false`. Weekly recap function writes mail docs in the same pass as recap docs.

Provider: SendGrid free tier (~100/day) for beta; swap to Postmark / SES at scale. Credentials via `firebase functions:secrets:set` — never in repo.

Compliance: unsubscribe link in every email deep-linking to settings; respect `users/{uid}/emailPrefs`; on account deletion, remove pending mail docs first. Configure SPF/DKIM/DMARC on the sending domain.

### OCR cypher recognition via ML Kit  (new)

Replace (or augment) the claim quiz with a camera-based OCR pass that
reads the cypher off the postbox. Solves two problems at once:

1. **Anti-cheat**: a photo of the actual cypher is presence evidence
   beyond GPS, harder to spoof than mock-location.
2. **UX**: the current quiz can feel arbitrary on first encounters.

Implementation sketch:

- `google_mlkit_text_recognition` (on-device, no API cost). Match the recognised text against `MonarchInfo.all` with fuzzy normalisation ("E II R" → `EIIR`, "G R" → `GR`, etc.).
- If OCR returns a clear winner → auto-fill the quiz answer and let the user confirm in one tap.
- If ambiguous → fall back to the existing quiz UI.
- Photo is optionally retained as a thumbnail attached to the claim (overlaps with the Backlog "claim photos" item — implement that first or share storage).

Risks:

- Worn / vandalised cyphers → OCR fails; quiz fallback covers it.
- Accessibility — text recognition shouldn't be required, so the quiz path stays the canonical input.
- Battery: ML Kit on-device is cheap but not free; cap to one OCR pass per claim attempt.

### Activity feed (privacy-controlled)  (new)

A timeline tab in the Friends section showing "Alex claimed an EVIIR
in BS6 this morning" with the existing display name + avatar. No exact
coordinates — outcode only, matching the existing privacy rule.

Data:

- `activityFeed/{uid}/items/{ts}` — denormalised mirror written by a Firestore trigger on `claims/{id}` create, fanned out to each of the claimant's friends. TTL 30 days via a daily cleanup function (or Firestore TTL policy).
- Per-user toggle `users/{uid}/notificationPrefs.activityFeedEnabled` (default true; opt-out hides the user from friends' feeds entirely).

Client:

- New tab inside `friends_screen.dart` ("Feed" alongside "List").
- Pull-to-refresh + paginated stream listener on the user's own `activityFeed/{uid}/items` collection.

Engagement risk: feeds drive comparison and can demoralise. Keep it private to friends and never show "ranks improved by X" — only "claimed Y".

### Additional sign-in providers — Microsoft, Facebook  (new)

Split out of the v1.6 Sign in with Apple work so that neither can block the iOS
release. Promote when there's evidence users actually want them — the current
email/password + Google + Apple set covers the overwhelming majority of UK
consumer sign-ins, and every extra provider permanently widens the account-linking,
re-auth, and erasure surface.

**Microsoft** — cheap. Generic OAuth via `OAuthProvider('microsoft.com')` with
`signInWithProvider`, no extra Flutter dependency. Needs an Entra ID (Azure AD)
app registration and the provider enabled in the Firebase console. Main question
is audience: this is a consumer geocaching game, so Microsoft accounts are a
weak fit outside a corporate crowd.

**Facebook** — expensive, and the cost is external. Requires the
`flutter_facebook_auth` SDK, a Meta Developer app, and Meta **App Review** for
`public_profile` + `email` (unpredictable turnaround, which is why it was kept
off the v1.6 critical path). It also adds compliance work: a hosted **Data
Deletion Callback** endpoint, Meta added to the processor disclosure in
`assets/legal/privacy_policy.md` and the mirrored `web/privacy-policy.html`,
and a corresponding Play Data Safety / App Store privacy-label update. Weigh
that against a login method whose consumer share has been falling for years.

Prerequisite for both: the account-linking policy and the provider-agnostic
`deleteAccount()` / `signOut()` refactor from the v1.6 Apple item. With those
done, each additional provider is mostly configuration.

### Live leaderboard with overtake animations  (was #104)

> Moved from v1.7 on 30 Dec 2026: the weekly board had three rows that day, so there
> are few overtakes to animate. Revisit when it regularly has 20.

Replace the `FutureBuilder` fetch of `leaderboards/{period}/entries` with `collectionSnapshots()`. Wrap in `AnimatedList` keyed by `uid`; diff orderings drive insert/remove/move. Reuse `flutter_animate` (landed in v1.2) for a ~1.2 s gold highlight flash on rank change.

Keep top-50 limit to cap listener cost. Provide a `MediaQuery.disableAnimations` short-circuit on slow devices. No backend changes — `startScoring` already writes deltas. Flag: `feature_live_leaderboard` in Remote Config.

### Postbox of the Day  (was #106)

> Replaced by **Cypher of the Week** (v1.8) on 30 Dec 2026: with about 10 active
> players, one box somewhere in the UK is out of reach for nearly all of them.
> Revisit when there are enough players for most days' boxes to have someone nearby.

Daily-rotating "POTD" worth 2× points. Morning push with a rough region hint; in-app banner above the nav bar when active and unclaimed.

Data: `postboxOfTheDay/{YYYY-MM-DD}` = `{postboxId, monarch, regionOutcode, announcedAt, expiresAt}` and an atomic `postboxOfTheDay/current` pointer. Claims get an optional `bonusReason: "potd"` tag.

Selection: scheduled function at 06:00 London. Weighted-random favouring rarer monarchs, excluding last-30-day picks (`postboxOfTheDay/history`), requiring at least one historical claim (avoid dead locations). Weight penalty for low-density regions.

Push: topic `potd` (or `rare_finds`), no exact coordinates. `startScoring` checks `postboxOfTheDay/current.postboxId` and applies 2× multiplier; logs `bonusReason: "potd"` and emits `potd_claimed` Analytics event.

Soft-launch: enable without 2× multiplier for a week to validate selection + notification; turn on the multiplier in week 2.

### Custom Analytics events and BigQuery export  (was #95)

> Moved from v2.0 on 30 Dec 2026. The basic funnel is now a v1.7 item; the rest,
> BigQuery included, can wait until the console's own reports stop being enough.

> **Partly started**: `lib/analytics_service.dart` exists, and the growth work
> already logs `share`, `invite_link_opened`, `invite_accepted`,
> `tutorial_complete`, `first_claim`, `sign_up`, `notification_preprompt` and
> `review_prompt_requested`. The claim/funnel events below and the BigQuery
> export are not done.

Instrument key actions + enable Firebase Analytics → BigQuery daily export so cohort/funnel/retention analysis runs in SQL.

Initial events: `claim_success` (monarch, region outcode, points, isFirstOfDay), `claim_failed_quiz`, `nearby_viewed`, `compass_viewed`, `friend_added`, `leaderboard_viewed`, `james_line_shown`, `streak_broken`, `signup_complete`.

Typed wrapper `lib/services/analytics_service.dart`. Strict param validation. Privacy: no PII, no exact coordinates (use outcode); opt-out toggle in settings.

BigQuery: enable linked dataset in console. Add `views/` directory with SQL for common slices (DAU, funnel, claim density by region); document each view in `docs/analytics/`. Ship event wrapper first, enable BigQuery export when there's at least one view ready.

### A/B testing onboarding and UX experiments  (was #94)

> Moved from v2.0 on 30 Dec 2026. An experiment can't reach a
> result at this size. Revisit at several hundred weekly claimers.

Firebase A/B Testing on top of Remote Config conditions (depends on the v1.4 Remote Config work and the Analytics work above landing first).

Candidate experiments: onboarding length (current James intro vs 2-screen condensed; metric `sign_up_complete`), compass granularity (8 vs 4 sectors; metric `claim_success`), empty-state CTA copy (metric `nearby_retry`).

Params as string Remote Config entries (`exp_onboarding_variant`, `exp_compass_sectors`, `exp_empty_copy`) with defaults; client reads active variant and logs `experiment_exposure` for slicing.

Risk: small DAU → long test duration. Pre-register minimum sample size; avoid overlapping experiments on the same surface.

### FCM topics per region and monarch-era  (was #100)

> Moved from v2.0 on 30 Dec 2026. Most region and
> monarch topics would have no one in them. Revisit at several hundred weekly claimers.

Topic taxonomy: `region_{outcode}`, `monarch_{code}`, `rare_finds`.

On login, subscribe to `monarch_*` for opted-in monarchs (default: all rare tiers) and `rare_finds`. On "use my location" grant, subscribe to `region_{outcode}` and store the outcode locally; on change, unsubscribe old, subscribe new.

New `onRareClaim` Firestore trigger sends to `rare_finds` / `monarch_{code}` / `region_{outcode}` when monarch is rare. Rate-limit per topic to max 3 messages per 24 h using `notificationRateLimits/{topic}` counter doc. Settings: "Rare find alerts" and "Claims in my area" toggles mirrored to `users/{uid}/notificationPrefs`. Quiet hours 22:00–08:00 local.

### Churn-risk retention push via BigQuery ML  (was #97)

Needs several hundred weekly players and the BigQuery export above. Firebase Predictions is deprecated. Modern path: train a BQ-ML logistic regression on the Analytics export.

Features: `daysSinceLastClaim`, `totalClaims`, `friendsCount`, `streakLength`, `sessionsLast7d`. Label: "did not return in next 7 days". Daily scheduled query writes predictions to GCS; Cloud Function `sendChurnPushes` reads predictions, filters `risk > 0.7 AND notificationPrefs.retentionEnabled`, sends one FCM per user per 7-day window.

Message: James-voiced and specific. "Your streak's looking lonely without you, squire. A VR box in BS6 is waiting." Quiet hours and per-week frequency caps.

Roll out the BQ model with monitoring only first; review prediction quality manually against actual return behaviour for 2 weeks; enable pushes to 10 % first.

---

## Done

- **#117** — Postbox-data problem reporting, admin review & OSM corrections.
- **#121** — Walk-to-destination route mode with corridor + detour scoring.
- **v1.2** — Intro polish: `flutter_animate` effects wired across every intro step
  (`7ea9820` + entrance-animation follow-up), confetti on Mega Points, intro smoke
  test. Shipped as `1.2.0+13`.
- **v1.3** — Platform foundations: EU region migration (Cloud Functions →
  `europe-west2`, Firestore → `eur3`) deployed; Firebase Performance custom traces
  across 6 flows; Crashlytics custom keys + non-fatal logging; Android Gradle 8.14
  / AGP 8.11.1 bump (Built-in Kotlin not yet viable). Shipped as `1.3.2+16`. The
  Remote Config game-balance work was split out to v1.4; operational migration
  follow-ups in `docs/plans/v1.3-region-migration-followups.md`.
- **v1.4** — Trust & safety: Remote Config game balance (`claim_radius_meters` +
  `points_by_monarch`, client + server templates reconciled with live); GDPR
  account deletion via a self-contained `onUserDeleted` trigger that anonymises
  rather than deletes claims; GDPR compliance finish (telemetry disclosure +
  Settings opt-outs, in-app/hosted privacy policy, `exportMyData` DSAR bundle,
  nightly `dataRetention` sweep); abuse detection in shadow mode (impossible
  travel, out-of-window, coord cluster, repeated device) with an admin review
  screen. Shipped as `1.4.0+18` (PR #170). App Check enforcement was split
  across v1.5 (server side) and v1.6 (iOS provider); abuse Phase 2 enforcement
  remains deferred.
- **v1.5** — Resilience & offline play: server-side App Check enforcement on the
  claim path; Phase 1 flaky-link survival (`attempts/{attemptId}` replay,
  timeouts + jittered retry, a `networkError` sheet stage, last-known-position
  fallback, `OfflineBanner`, cached-read chips); Phase 2 backdated-claim backend
  (`_claimCore.ts`, `eventTime` + backfill, the two-sided travel-speed check,
  `streakFromClaimDays`, `flushOfflineClaims`); Phase 3 warm-path offline
  claiming (HMAC `scanId`, `claim_outbox.dart`, `outbox_sync.dart`). Phase 4 was
  not built. PR #179, shipped as `1.5.0+20`. Travel-speed hard reject made
  log-only in #180.
- **v1.6** — Reach: iOS on the App Store since 3 Nov 2026 (build 454, 1.5.3,
  iPhone-only, signed CI builds to TestFlight); Sign in with Apple on iOS,
  Android and the web, with Apple token revocation on deletion; iOS App Attest
  and web reCAPTCHA Enterprise App Check providers. PRs #199, #201, #202, #203,
  #205, #217.
- **Growth (Oct–Nov 2026)** — invite codes and links
  with the two-way friend add and "Added you" (`c35ae5e`, `9a36a69`,
  `1619813`); share cards (redesigned in #238 with an optional player photo,
  shared as re-rendered pixels only, so no EXIF); the post-claim notification
  pre-prompt and store-review prompt; growth analytics events; iOS push delivery
  and foreground banners (`a31b8ed`). Plan and checklist in
  `docs/marketing-plan.md`.
- **Annual recap (app 1.6.1, Nov 2026)** — "Your Postboxes Unpacked" (#197,
  merged 11 Nov): a story recap with a share image, built by the scheduled
  `buildUnpacked` at 03:00 on 19 Dec and open 19 Dec–15 Jan behind two client
  Remote Config flags. The launch push only goes to apps that send an
  `appVersion`. Fixes from a real-data preview (`3efd55d`, `9a656a3`, `eafef75`,
  28 Nov) shipped in 1.6.2; it launched on 19 Dec.
- **Shipped outside the release plan** — the streak-loss reminder notification
  (`streakReminder`, #168); the daily OSM → Firestore import in CI
  (`osm-import.yml`, #214); R8 optimised resource shrinking (#183).
- **Shipped outside the release plan (Nov–Dec 2026)** — Wear OS Google sign-in
  repaired (broken since May; `16dedd6` on 19 Nov, then the legacy Google
  Sign-In API in `75fb665` on 6 Dec); ignore an "Added you" suggestion on the
  Friends screen (`f5c5325`); hosted web pages rebuilt in Tailwind 4, with
  robots.txt, a sitemap, llms.txt and a branded 404 (`1f4daaa`, `e018085`);
  Android prepared for AGP built-in Kotlin, now held back only by
  `in_app_review` (#240); CI pinned to Flutter 3.47.9 (#247).

## Open drafts and exploration (no release commitment)

- **#223** — Claim postboxes from recorded workouts (Health Connect). **Held as a
  draft on purpose.** Health permissions in a Play release make every later Play
  upload wait on Google approving the Health apps declaration, and minSdk 26
  drops Android 7 devices. Before merging, finish the PR's checklist: the Fitbit
  route check on a real phone, the Play declaration and Data safety answers, and
  the deploy order (hosting → functions + rules → RC). Separately, an open
  product decision before widening `ACTIVITY_CLAIMS_AUDIENCE` beyond `admin`:
  the server can't prove a route was walked, and the abuse signals only record.
- **#249** — Postbox links (draft since 20 Nov, now planned for v1.7): a public page per postbox at
  `/postbox/{CODE}`, app links into the claim flow, and an opt-in QR on share
  cards. Codes are opaque on purpose, because the OSM id would reveal where a
  home postbox is. The backend isn't deployed and it has never been tested end
  to end on a device. Deploy order: indexes + rules → functions → hosting → app
  releases. Add `/postbox/*` to the AASA only once an iOS build that handles it
  is live. Merge `master` into it again first: it conflicts now that #285 to
  #290 have landed (keep both sides). QR stickers on real postboxes are parked (Postal Services Act 2000
  s.86).
- **#248** — Flutter 3.50 and `package:material_ui` (draft since 19 Nov). CI
  stays pinned to 3.47.9 until it merges; move the pin in the same change. It
  wraps flutter_map's attribution widget in the deprecated
  `MaterialUiCompatibilityBridge`, to remove once flutter_map moves to
  material_ui.
- **#113** — Postie avatars. Rebased and reviewed on 30 Dec, still unmerged;
  tracked under v1.7.
- **#120** — Android XR scaffold (draft, opened 2026-05-15, last touched
  2026-11-04). Exploratory; revisit when Jetpack XR artefacts are out of alpha.
  Close after 6 months untouched (May 2027).
- **Dependabot** — 11 open bump PRs (#265, #272, #275–#283) since the December
  roll-up (#273). Roll them up on an integration branch again.

---

## How to use this doc

1. When starting a v-numbered release, copy its **Ship gate** into the release PR's body so it's the merge checklist.
2. Promote one item at a time from Queued → In flight on a feature branch named `feat/<area>` or `chore/<area>`.
3. Update this file's status when work begins (`Queued` → `In flight`) and again when shipped (move into the matching version's **Done** sub-list, or to the top-level Done list with the merged PR link).
4. Keep entries flat. Deep design detail lives in the PR body, not here.
