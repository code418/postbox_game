# Postbox review dashboard

A local, desktop-first admin tool: a replacement for the app's **Admin · Reports** screen, plus read-only views of flags, players, postboxes and the game's switches. Its main view is a keyboard-driven queue of problem reports, and for each report:

- a map of the reported spot, photo EXIF positions, stored boxes nearby, other reports and live OSM nodes, with optional aerial imagery;
- Google Street View from the nearest panorama, aimed at the spot;
- duplicate checks;
- reporter context;
- a preview of what a cypher correction will rescore;
- a batch `.osc` builder for OSM follow-up.

The queue updates live as reports arrive or are reviewed elsewhere (the top bar says if live updates pause). Reports that are probably about the same box are grouped, so you can accept one and reject the rest in one go.

## Views

| View | Key | What it does |
| --- | --- | --- |
| Queue | `g q` | Pending reports, oldest first. Likely duplicates are grouped: new-box reports within 30 m of each other, or cypher reports on one box. Accepting one offers to reject the others as duplicates once the accept has succeeded (on by default for new boxes). |
| History | `g h` | Reviewed reports, with a search box (`/`) for the report id, reporter, postbox or reference. A rejected report can be **reopened**: it goes back to the queue and the old review is kept in `reviewHistory`. Accepts can't be reopened, and nor can reports whose photos and note data retention has removed. |
| OSM edits | `g o` | Accepted reports waiting for an OSM upload (see below). |
| Flags | `g f` | The shadow-mode anti-cheat flags (`moderationFlags`), read-only. Filter by review state, severity, reason or player; each flag shows its signals against the thresholds. The overview has totals by reason, week and player, and a what-if that loosens the four tunable thresholds and counts how many flags would remain. Stored flags only exist where today's thresholds were breached, so it can only explore loosening them. Marking a flag reviewed stays in the app. |
| Players | `g p` | Find a player by the start of their display name, their uid or an invite code. Shows their account, trust, flags, stats, friends count, their newest 500 claims on a map and in a table, and their reports. Never their email or phone. |
| Postboxes | `g b` | Look a box up by `osm_…`/`manual_…` id, OSM node id or exact reference: its map, OSM links, corrections, claim count, latest claimants and reports. With none chosen it runs three data-health checks (cached for 10 minutes): unknown cyphers on boxes and claims, boxes added from reports that OSM now has within 30 m, and boxes pruned from OSM that were claimed in the last 30 days. |
| Status | `g s` | Read-only: maintenance mode in both Remote Config templates, the scoring config the functions use, the offline-claim switches, the reports listener, and where this year's Unpacked recap stands, with a line on what to do next. |

Only the Queue, History reopen and OSM edits write anything. Every other view only reads.

It works on **production data**. Accept and reject run `performReview` in `functions/src/reports.ts`, the same code the `reviewReport` callable runs, through the Admin SDK. Rescores and leaderboard updates happen exactly as they do from the app.

## Layout

- `admin_dashboard/` is the frontend: Vite, React, TypeScript and Leaflet. It shares only types with the backend, imported from `functions/src/_reviewTypes.ts`.
- `functions/src/scripts/review_dashboard/` is the server: `node:http` on 127.0.0.1 with no extra dependencies. It reuses the functions modules directly, so there's one copy of `firebase-admin`.

## Run it

```sh
# once, and after frontend changes
cd admin_dashboard && npm ci && npm run build

# credentials: a service-account key for the project...
export GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json
# ...or your own: gcloud auth application-default login
#                 gcloud auth application-default set-quota-project the-postbox-game

cd ../functions
npm run review-dashboard -- --reviewer <uid or email of an admin>
```

The server prints a link like `http://127.0.0.1:8790/#t=…`. Open it. The `#t=` part is a one-time key for this run, and the API refuses requests without it.

| Option | Effect |
| --- | --- |
| `--reviewer <uid\|email>` | Required. Recorded as `reviewedBy` and `correctedBy`. The account must hold the `admin` claim (`node set_admin.js <uid>`). |
| `--port <n>` | Port on 127.0.0.1 (default 8790). |
| `--open` | Open the link in your browser. |
| `--ignore-maintenance` | Allow reviews while Remote Config `maintenance_mode` is on (blocked by default, as in the app). |
| `--dev`, `--dev-port <n>` | Use the Vite dev server instead of `dist/` (see below). |

Set `GOOGLE_MAPS_API_KEY` to show Street View inside the dashboard (see below). It's read from the environment rather than a flag, so the key stays out of `ps` and your shell history.

The server won't start unless it can reach Auth, Remote Config (server and client templates) and Storage with your credentials. Without that check, a rescore could silently use different points from production.

## Keys

Press `?` in the dashboard for the full list.

**Moving around**
- `j`/`k` (or the arrow keys): next and previous report.
- `p`: photos.
- `o`: show live OSM post boxes on the map.
- `v`: cycle the map, aerial imagery (with a Maps key) and Street View.
- `e`: open the spot in iD.
- `g` then `q`, `h`, `o`, `f`, `p`, `b` or `s`: switch view (see the table above).
- `/`: focus the search box (History, Flags, Players, Postboxes).

**Deciding**
- `a`: start an accept.
- `1` to `9`: accept with a cypher, in reign order. `0` is plain.
- `r`: start a reject, then `1` to `9` picks a reason.
- `n` / `f`: type a note / a reference.
- `Enter`: confirm.
- `Shift+Enter`: confirm despite a warning: a likely duplicate, or a cypher the box already has.
- `Esc`: cancel.

**Batch reject**
- `x`: add the report to the batch or remove it.
- `Shift+R`: reject the whole batch.

Accepting a cypher correction is blocked until its impact preview has loaded. A half-made decision is kept if you move to another report and back. Shortcuts work with Caps Lock on.

## Street View

The **Street View** tab (or `v`) swaps the map for Google Street View from the nearest outdoor panorama within 50 m. The camera faces the reported spot, or the box for a cypher report. Below it you see how far away and when the image was taken. It warns you when the image is over 25 m away or at least 3 years older than the report.

To see it inside the dashboard, the server needs a Google Maps Platform key that can use the **Maps Embed API** and the **Street View Static API**. Both are free for this use: embeds have no charge, and the dashboard only makes Street View *metadata* requests, which cost nothing and use no quota. To create one:

```sh
gcloud services enable maps-embed-backend.googleapis.com street-view-image-backend.googleapis.com --project the-postbox-game
gcloud services api-keys create --project the-postbox-game --display-name="Review dashboard Street View" \
  --api-target=service=maps-embed-backend.googleapis.com \
  --api-target=service=street-view-image-backend.googleapis.com
```

Then pass the key string when you start the server: `GOOGLE_MAPS_API_KEY=<key> npm run review-dashboard -- --reviewer <uid>`.
- **Restrict it by API, not by website.** The server looks up panoramas itself and sends no referrer, so a key limited to websites would refuse those lookups.
- **Keep it private.** The browser sees it in the embed URL, but nothing outside your machine does.

Without a key the tab shows a button that opens Street View in Google Maps instead. That still needs no key, but the camera isn't aimed.

## Aerial imagery

With `GOOGLE_MAPS_API_KEY` set, the map gets an **Aerial** option (`v` cycles Map, Aerial, Street View). It uses Google Map Tiles API 2D satellite tiles, so the key also needs the **Map Tiles API**:

```sh
gcloud services enable tile.googleapis.com --project the-postbox-game
gcloud services api-keys update <key id> --project the-postbox-game \
  --api-target=service=maps-embed-backend.googleapis.com \
  --api-target=service=street-view-image-backend.googleapis.com \
  --api-target=service=tile.googleapis.com
```

Billing (checked December 2026): the 2D Map Tiles SKU includes 100,000 free tile loads a month, then $0.60 per 1,000. Session and attribution requests aren't billed. Tiles only load when you switch to Aerial. The map shows Google's copyright line for the area in view; Google's attribution policy also asks for its logo, which the dashboard doesn't show yet (the page can't load images from other sites, so the logo would have to be added to the repo).

## OSM edits

Accepted reports stay listed under **OSM edits** until you record them as uploaded or as needing no upload.

**Building the file.** **Build .osc** merges the selected reports into one osmChange file:
- Modifies use each node's *current* OSM version and tags.
- Edits OSM already has are skipped.
- A new box is held back if OSM already has a post box within 30 m.

**Uploading.** Open the file in JOSM, check it, and upload it with the suggested comment. Then record the changeset id, plus the new node ids if you have them. Nothing is ever uploaded to OSM from here, in line with the OSM automated-edit policy.

## Development

```sh
cd functions && npx tsc -w                       # rebuild the server on change
REVIEW_DASHBOARD_TOKEN=<32+ chars> node lib/scripts/review_dashboard/main.js --reviewer <uid> --dev
cd admin_dashboard && npm run dev                # http://127.0.0.1:5173/#t=<same token>
```

Tests:
- `cd admin_dashboard && npm test` covers the key map, decision rules, queue helpers, duplicate clusters, the event-stream parser, the Unpacked next-step line and the flag what-if (`node:test`). CI runs it, with the type check and build, in `.github/workflows/admin-dashboard.yml`.
- `cd functions && npm test` covers the server and domain modules.
