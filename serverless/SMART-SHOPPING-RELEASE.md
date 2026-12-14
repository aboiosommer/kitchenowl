# MANZIL V2.2 release and rollback

V2.2 adds editing, priority, postponement, cancellation and restore to the existing shared list. Cancelling preserves the item. Undo reverses completion within the same cycle. Repeating a completed purchase archives its full snapshot and creates a separate cycle. The existing item identifiers, catalog and favorites remain in use.

| Starting state | Available changes |
| --- | --- |
| Pending | Edit, complete, postpone, cancel |
| Postponed | Edit, complete, reschedule, cancel, restore |
| Cancelled | Restore |
| Completed | Undo or repeat from the catalog |

`households/home/items/{id}` retains the existing schema and adds `priority`, `notes`, `postponement`, `cancellation`, `spending`, `revision` and `eventId`. Records created before V2.2 read as revision zero with normal priority and empty notes. Their original cycle is retained through the first update. Earlier purchases are read from the existing immutable archive. No bulk migration or backfill is needed.

`households/home/activity/{id}` records authenticated actor UID, server time, item and cycle, revision, status change, quantity and unit change, priority, and optional postponement, cancellation and actual spending details. Rules require matching item and event writes in the same commit, check the prior state, reject actor spoofing and require exact archival on repeat. The existing roster remains server-administered. All other household paths are denied. The UI holds list and activity data in memory, clears them on sign-out, and uses per-account favorites.

A purchase with optional spending stores integer fils and permits an optional retailer and purchase date. Due dates use Kuwait midnight and surface in the active view when the app opens, resumes on a new day, or reconnects. The activity view reads the latest 40 events on demand and the item activity view filters that window. No scheduled jobs, additional Firebase projects, storage buckets, or paid services are required.

## Deployment

1. Verify the project, its primary Hosting site, membership, user count, public-registration setting, current rules and Hosting releases, and disabled billing. Record a masked document fingerprint. Test on local disposable emulators, build from the tested commit, compile the rules in Firebase, and wait for the candidate branch checks. Inspect mobile Chromium and WebKit artifacts before promotion.
2. Release rules and Hosting to `manzil-bdcbf` only. Publish the rules first so the new client can use atomic writes as soon as its assets are live. A still-open older client may briefly reject write attempts until its service worker reloads the app.
3. Compare served assets and service worker against the build. Confirm project billing, release metadata, deployed rules, household denial for guests and the masked data snapshot. Use the existing members for the live two-device acceptance check without collecting their credentials.

## Rollback

Use the last verified Hosting release from Firebase Hosting release history. Before any V2.2 write, an emergency full rollback may also restore the previously active ruleset if the masked snapshot confirms production has received zero V2.2 writes. Once any V2.2 record or activity exists, keep V2.2 Firestore rules active and fix forward. A temporary rollback to the old Hosting release is read-only for household mutations under the new rules. Restoring the previous rules after modern writes would permit changes without activity and could allow old clients to miss lifecycle states.

## iPhone acceptance

On both already approved devices, open MANZIL from the Home Screen while connected. Verify that each sees the same pending list. Add a temporary household item, edit it, postpone it with and without a date, restore it, and complete it. Check the other phone's purchaser label and activity. Undo, complete again, and repeat with a different quantity to confirm that the old purchase stays in the archive. Finish by cancelling the temporary item. Test the date picker and Notes with the iOS keyboard open, then disconnect and reconnect one phone. WebKit emulation covers layout and offline shell behavior. Physical iPhone acceptance requires access to the devices.
