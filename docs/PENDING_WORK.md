# Pending Work Register (updated 2026-12-13)

Single inventory of remaining gaps and phased work, consolidating
`docs/IMPLEMENTATION_GAP_ANALYSIS_2026_10_11.md`, `docs/GAP_ANALYSIS_2026_10_09.md`,
`docs/open-decisions.md`, `docs/backlog.md`, `docs/security-review.md`, the P1 plan
(`docs/plans/2026-10-11-p1-product-depth-implementation.md`), and the i18n effort.

Legend: **Done** · **Partial** · **Pending** · **Blocked** (needs a decision).

---

## 1. Internationalization (i18n)

Languages: `en` (default/fallback), `sn`, `nd`, `af`, `zu`, `fr`, `pt`, `sw`. No RTL yet.
Guardrails: `pnpm i18n:check` (CI), `eslint-plugin-i18next/no-literal-string` (scoped),
format helpers, `AGENTS.md` rule. Use `t('<namespace>:<key>')`.

- **Phase 0 — foundation: Done** (`e6d9d87`). `contract.i18n`, `packages/i18n`, web/mobile
  providers + switchers, `src/lib/format.ts`, `i18n:check`/`i18n:report`, CI wiring, AGENTS rule.
- **Phase 1 — web extraction: Done** (2026-11-22). Every web page and component uses `t()`,
  including toasts, prompts, placeholders and accessible labels, and dates/numbers go through
  `src/lib/format.ts`. New namespaces: `admin`, `publicRace`, `landing`; `liveTracking` filled
  in. `i18next/no-literal-string` now runs on every `src/**/*.tsx` and `app/**/*.tsx` file in
  `jsx-only` mode with user-facing attributes checked, so new hardcoded text fails lint. The
  static `<title>`/`<meta>` in `app/root.tsx` stay English (rendered before i18n loads).
- **Phase 2 — mobile extraction: Done** (`3292f01`). Every mobile screen uses `t('mobile:…')`.
- **Phase 3 — backend: Done** (`3292f01`, `V58__user_preferred_locale.sql`). Per-user
  `preferred_locale`, `Accept-Language` fallback (`UserLocales`), `MessageSource`-backed email and
  notification text (`LocalizedMessages`), stable API error codes mapped to client strings.
  Only `messages.properties` (English) exists; add `messages_<lang>.properties` as translations land.
- **Phase 4 — languages: Done for mobile and web.** Mobile (PR #46): `sn/nd/af/zu/fr/pt/sw`
  catalogs for `mobile`, `account`, `legal` and `common`. Web (2026-11-25): every web namespace
  (`apps/web/src/i18n/locales/<lang>/*.json`, 1,335 keys) plus the shared `common` and `status`
  catalogs in all seven languages. English is bundled; other languages load on demand
  (`ensureLocaleLoaded` in `src/i18n/index.ts`, one chunk per namespace and language), and
  `src/test/web-translations.test.ts` checks key and placeholder parity. `pnpm i18n:check` reports
  only the 42 intentionally English legal document bodies. Machine translated: needs
  native-speaker review (especially `sn`, `nd`, `zu`). Backend catalogs are still English-only.

## 2. Audit remediation (2026-10-11 audit)

- **Section 1 — backend capability → client surface: Done** (`c7f154a`), plus admin CRUD UIs and
  route rendering (`1657677`). Note: web Google OAuth button still missing (needs Google Identity
  Services + `VITE_GOOGLE_CLIENT_ID`); live-athlete list and route import/rendering partly wired.
- **Section 2 — no-op / third-party integration logic: Done** (`388b774`): SMS/WhatsApp honest
  status, FCM token pruning, templates applied, mobile push listeners + unregister, Impinj
  `isConnected`, gateway `eventOrigin`, RFID error metric, MapLibre fallback removed.
- **Section 3 — deceptive UI: Done** (`388b774`): settings copy, no-op dashboard controls,
  random sparkline, phone seeding.
- **Section 4 — contract / doc drift: Done** (`b7c737f` and the 2026-11-08 audit).
  - All controller routes are declared in `packages/contracts/contract.json`; both clients
    resolve paths from the contract.
  - `scripts/validate-contracts.mjs` fails on controller ↔ contract drift in either direction.
  - `docs/api-contract.md`, the backend README WebSocket/timing sections, and the RFID runbook
    were corrected in the 2026-11-08 audit.
- **Section 5 — dead code: Done** (2026-11-22). Removed: `ResultComputation.finishSeconds`, the
  duplicate `toFieldDto` (now `mapper/RegistrationFieldMappings`), tables `refresh_tokens`/
  `email_templates`/`email_logs` (`V59__drop_unused_legacy_tables.sql`); web `App.tsx`/`main.tsx`/
  `index.html`, `components/ui/buttons.tsx`, compiled `vite.config.js`/`.d.ts` (`tsc -b` now emits
  to `node_modules/.tmp`), deps `papaparse`/`@types/papaparse`/`react-hook-form`/`cmdk`/
  `input-otp`; mobile `swr`, `@rnmapbox/maps` (and its config plugin), `lib/mobile-runtime.ts`,
  `LiveStats.estimatedFinishTime`, web SQLite stub logging. Kept because they are in use:
  `GeoTelemetryService` (distance in `TrackingServiceImpl`), `checkpoint_volunteers`
  (`RaceStaffAssignmentRepository`), the `checkpointRecords` endpoint (staff recent entries),
  `expo-linking` (expo-router peer), `expo-system-ui` (`userInterfaceStyle`), `expo-web-browser`.
- **Section 6 — genuinely missing features: Partial.**
  - Results: personal bests, qualification status, and cross-race history endpoints/UI added.
  - CSV **timing/checkpoint** imports added; import preview and participant Excel export added.
  - AI depth: deterministic dropout-risk foundation added; forecasting/fraud/LLM remain pending.
  - Printable bibs: 1D barcode, sponsor branding, accent color, and template metadata added.
  - Media: bib and face photo matching is designed (see §12); social sharing remains pending.
  - Mobile parity: **Done.** Operations timing, offline staff capture queue, certificates (including
    private races, PR #51), race-wide leaderboard/search (#45), photo gallery (#48), race map
    (#51) and in-app email-link screens (#51).
  - Race depth: timezone, stages, sponsors, cancellation reason, and bib branding added; advanced stage classifications remain pending.
  - PWA: manifest and offline shell added; install/offline device evidence pending.

## 3. Product / enterprise (P2 from gap analysis)

- **`gps_locations` partitioning** — see §4 decision; retention + index already in place.
- **Event-driven scale** — external WebSocket relay, event bus; durable import queue is partly
  done (`import_jobs` + `ParticipantImportProcessor` recovery).
- **GDPR** — self-service export/consent/erase and re-acceptance when the privacy policy or terms
  version changes are done (legal acceptance gate, web and mobile). Remaining: retention-exception
  documentation (`docs/backlog.md` item 5) and query-based PII-absence tests for every public
  endpoint (today only some public controller tests assert PII absence).
- **Observability/docs** — `docs/architecture.md` + `docs/er-diagram.md` done; annotated OpenAPI
  and user/admin manuals pending.
- **Ops** — k8s manifests, deploy workflow and Prometheus alerts done; backup automation, full
  IaC, CDN and load/CDN tuning pending.

## 4. Decisions required (`docs/open-decisions.md`)

| # | Item | Status |
|---|---|---|
| 1 | SMS/WhatsApp provider | Decided — WhatsApp via Meta Cloud API; SMS disabled for this release |
| 2 | Object storage (S3 / MinIO) | Done in code — `AwsS3MediaStorage` / `MinioMediaStorage`; provider smoke evidence pending |
| 3 | Apple OAuth (Services ID/team/key) | Deferred — production disables OAuth; Google OAuth is dev/test only |
| 4 | `gps_locations` partitioning (window + cadence) | Blocked — ops migration |
| 5 | Public-endpoint rate limiting | Done — OAuth 10/15m per IP; RFID 120/min per IP + 600/min per reader key (heartbeat excluded); public spectator endpoints 120/min per user or app install under a 1200/min per-IP ceiling (PR #51) |
| 6 | Client i18n | Decided — see §1 |

## 5. Security residual risks (`docs/security-review.md`)

- Pesepay refund endpoint contract unverified against provider docs.
- Google verification depends on the remote tokeninfo call (no local JWKS cache).
- OAuth, RFID and public spectator throttling are implemented; production Redis enforcement and
  alerting still require deployment/runtime verification.
- Public heatmap cells need at least `TRACKING_HEATMAP_MIN_PARTICIPANTS` (default 3, minimum 2)
  distinct athletes (PR #52). Comparing overlapping time windows can still reveal that an
  unnamed runner crossed a cell; fixed public time buckets would close this.
- Erase irreversibility is mitigated by the grace period + cancel path (done).

## 6. Environment / CI caveats

- As of 2026-11-22 every CI job runs on GitHub Actions (PRs #8, #30, #42, #50): `backend` (including the
  PostGIS Flyway smoke test for V1–V58), `javascript`, `load-smoke`, `containers` (Docker builds, a
  web image smoke test including app-link files, and Trivy image scans), `dependency-security`, and `deployment-preflight`. `e2e` (Cypress) is still
  skipped in CI.
- Accepted dependency advisories and their expiry dates are listed in
  `docs/RELEASE_READINESS.md` → *Dependency audit exceptions* and in `.trivyignore`.

## 7. Suggested sequencing

1. **§2 Section 5 dead-code removal** (low risk, in progress).
2. **Mobile release readiness** (§9): device testing, deployment values, translation review,
   store listings.
3. **Native-speaker review** of the web and mobile translations (§1 Phase 4).
4. Verify the deployed Redis-backed rate limits and metrics.
5. Resolve the remaining **§4** decisions (Apple OAuth, partitioning) and capture S3/MinIO,
   WhatsApp and Pesepay refund provider evidence.
6. **Spring Boot 4 migration** before 2027-02-17 (§8).
7. **§2 Section 6** product features still pending (AI forecasting/fraud, facial matching,
   social sharing, advanced stage classifications) — each needs a product and privacy decision.

## 8. Dated security to-dos

| Due | Item | Status |
| --- | --- | --- |
| **2026-12-15** | Raise the `websocket-driver` override to `^0.8.3` (14 days old that day) and remove GHSA-mxfr-rg9v-vp3c and GHSA-pgmr-8h6h-x8vv from `auditConfig.ignoreGhsas` CVE-2026-144302 and CVE-2026-144303 from `.trivyignore` (they expire there on 2026-12-31), and both GHSAs from the dependency review `allow-ghsas` in `.github/workflows/pilot-validation.yml`. | **Done** 2026-12-31 |
| **2027-01-01** | Raise the `ws@>=8.0.0` override to `^8.23.4` and remove GHSA-8862-65x6-997w and GHSA-25qv-j4h4-x525 from `auditConfig.ignoreGhsas`, CVE-2026-162250 and CVE-2026-162251 from `.trivyignore` (they expire there on 2027-01-31), and both GHSAs from the dependency review `allow-ghsas`. | **Pending** |
| **2027-01-10** | Raise the `node-forge` override to `^1.5.0` and remove its six GHSAs (GHSA-9qhm-wq3j-j774, GHSA-q5xr-2c22-5qfr, GHSA-6jp5-wpxx-g65c, GHSA-wh4r-fjr5-fj52, GHSA-7v6x-962f-pq9p, GHSA-54mv-5qqw-jjmg) from `auditConfig.ignoreGhsas` and `allow-ghsas`, and their CVEs from `.trivyignore` (they expire there on 2027-01-31). | **Pending** |
| **2027-02-17** | **Migrate the backend to Spring Boot 4** (Spring Framework ≥ 7.0.9) and remove the CVE-2026-47884 / CVE-2026-47890 / CVE-2026-59313 / CVE-2026-47889 / CVE-2026-59282 lines from `.trivyignore`. Plan: `docs/plans/2026-11-17-spring-boot-4-migration.md`. | **Pending** |
| **2027-05-16** | Re-review the accepted JavaScript advisories (`image-size` via Metro, `decode-uri-component` via React Navigation, `picomatch` via Expo CLI/Metro, the 21 `tar` advisories via Expo CLI, `domutils` via `react-native-svg`): upgrade Expo/React Navigation if fixed versions are compatible, otherwise renew with a new review date. `picomatch` (GHSA-fc5q-39xc-vjpf, PR #47) is only in `pnpm-workspace.yaml` `auditConfig.ignoreGhsas`, not `.trivyignore`, so the expiry workflow does not track it — check it manually. The `tar` entries are in `auditConfig.ignoreGhsas`, `.trivyignore` and the dependency review `allow-ghsas`; drop them from all three when an Expo upgrade moves Expo CLI to `tar` 8. | **Pending** |

Reminders are automatic: `.github/workflows/security-exception-expiry.yml` runs every Monday and,
from 45 days before an expiry, opens (then comments weekly on) a GitHub issue labelled
`security-exception-expiry`, assigned to the repository owner. When an exception expires, Trivy
stops ignoring it and the `dependency-security`/`containers` CI jobs fail.

## 9. Mobile release readiness

The mobile app is feature-complete for the planned scope (see §2 Section 6). Before a store
release:

- **Device testing — Pending.** Nothing has run on a phone or simulator: maps, camera scanning,
  payment browser, push routing, background GPS, email links. There is no device test suite
  (Detox/Maestro).
- **Deployment values — Pending.** `VITE_MAPBOX_TOKEN` (web maps, `.env.pilot`); a production tile
  provider for `EXPO_PUBLIC_MAP_TILE_URL` (mobile defaults to Leaflet on OpenStreetMap's public
  tiles) or Google Maps keys if `EXPO_PUBLIC_MAP_PROVIDER` is `native`/`google`; `APP_LINKS_IOS_APP_IDS`, `APP_LINKS_ANDROID_PACKAGE`,
  `APP_LINKS_ANDROID_SHA256_FINGERPRINTS` (`.env.pilot`) and `EXPO_PUBLIC_WEB_URL` (app build)
  for in-app email links; push credentials (Firebase `google-services.json` as the EAS
  `GOOGLE_SERVICES_JSON` file variable, `FCM_SERVICE_ACCOUNT_JSON`, and an APNs auth key as
  `APNS_KEY_ID` / `APNS_TEAM_ID` / `APNS_PRIVATE_KEY`); `MOBILE_IOS_STORE_URL` /
  `MOBILE_ANDROID_STORE_URL` for the update screen.
- **Translation review — Pending.** Native-speaker review of all non-English mobile strings.
- **Store work — Pending.** Listings, screenshots, Apple privacy labels and Google data safety
  (location, install id, photos).
- **Store blockers needing owner input — Pending.** App icon and splash artwork (`app.json` has
  none); real `operatorName`, `operatorAddress` and `contactEmail` in `packages/contracts/contract.json`
  (the privacy policy and the `/account-deletion` page show the placeholders); legal review of the
  account deletion page's retention wording.
- **Store console declarations — Pending.** Google Play: foreground service (location) declaration
  with a short video, Health apps declaration (blood type, conditions, allergies), Data safety, account
  deletion URL `<web>/account-deletion`, app access credentials. App Store Connect: privacy labels matching
  `ios.privacyManifests`, age rating, review notes (demo athlete account, demo race, sample checkpoint QR,
  SOS sandboxed, entry fees are for a physical event).
- **Known limitations (accepted):** videos open in the browser (no in-app player); the public
  media list is not paginated and media is served `no-store`.

## 10. Registration-to-results flow audit (2026-11-23)

21 findings are logged in [`docs/FLOW_AUDIT_2026_11_23.md`](FLOW_AUDIT_2026_11_23.md).
The six High items are **Done**:
- published results list rejected and waitlisted sign-ups;
- positions ignore wave and chip starts;
- athlete cancellation can rewrite DQ or DNF to DNS;
- inconsistent fee rules;
- closed and draft races still accept registrations;
- non-starters are never set to DNS at completion.

The Medium items, FL-07 to FL-12, are **Done**, along with FL-13.
The Low and Info items, FL-14 to FL-21, are **Done**.

## 11. Unified wallet (planned 2026-12-13)

**Pending.** Replace the ticket-only wallet on web and mobile with one Apple/Google-Wallet-style wallet holding
event tickets, gate passes (matched by verified email) and race entries, plus optional "Add to Apple Wallet" and
"Add to Google Wallet" exports that stay hidden until their credentials are configured. Bank and payment cards
are out of scope (only card issuers can provision payable cards, and storing card numbers brings PCI DSS scope).

- Design: [`docs/plans/2026-12-13-unified-wallet-design.md`](plans/2026-12-13-unified-wallet-design.md)
- Plan: [`docs/plans/2026-12-13-unified-wallet-implementation.md`](plans/2026-12-13-unified-wallet-implementation.md)
  (25 tasks in 6 phases; phases 1–3 ship the in-app wallet, 4–5 the phone-wallet exports)
- How to run it: execute the plan with a separate agent per task (subagent-driven development), with a review
  between tasks, as the owner prefers.
- Before phases 4–5 can be tried for real: an Apple Developer account with a Pass Type ID certificate, and a
  Google Wallet issuer account with a Google Cloud service account.

## 12. Race photo matching by bib and face (planned 2026-12-13)

**Pending.** Official race photographers upload photos, and the platform delivers each one to the runners in it:
bib-number matching for everyone, plus face matching only for runners who explicitly opt in (using their profile
photo and an optional selfie). Uncertain matches go to a review queue, and runners get "We found N photos of you".
Data protection follows Zimbabwe's Cyber and Data Protection Act, POPIA and GDPR: a separate unticked opt-in for
face matching, no face processing for anyone who hasn't opted in, deletion on withdrawal, a fixed retention period,
guardian consent for minors, encrypted face data, audit logs and a DPIA before launch.

- Design: [`docs/plans/2026-12-13-photo-matching-design.md`](plans/2026-12-13-photo-matching-design.md)
- Decisions needed before planning: face-matching technology (self-hosted model or cloud service), bib text
  recognition engine, face-data retention period, who reviews uncertain matches, and how guardian consent is
  collected.
- Then: write an implementation plan and carry it out with a separate agent per task, as for the wallet (§11).

## 13. Strava and health-platform integrations (logged 2026-12-13)

**Pending; not yet designed.** Let runners keep training where they already do, instead of rebuilding Strava,
by connecting the platform to the fitness services they use:

- **Strava:** connect an account with OAuth. Send each finished race to the runner's Strava as an activity,
  with the GPS track and official time (Strava upload API, GPX/FIT). Optionally read the runner's recent runs
  to show training context.
- **Apple Health (iOS) and Health Connect (Android):** write race activities, and read recent runs, with the
  runner's permission.
- **Garmin (optional):** Garmin Connect, for runners who track with Garmin watches.

Points to settle in the design:
- **Strava:**
  - API rate limits: 100 requests per 15 minutes and 1,000 per day by default, raised on request.
  - The API agreement and brand rules, including "Powered by Strava" and limits on showing one athlete's data
    to others.
  - Webhook subscription for new activities.
- **Apple Health and Health Connect:** both need native modules, so a development build. They also need App
  Store and Google Play health-data declarations, and Health Connect permission declarations in the Play
  Console.
- **Garmin:** approval into the Garmin Connect Developer Program first.
- **Data protection:** health and location data are sensitive.
  - Explicit, per-service opt-in.
  - Request the minimum scopes.
  - Disconnect revokes tokens and deletes imported data.
  - Tokens stored encrypted.
  - Covered by data export and account deletion.
- **Scope order:** start with "send my race to Strava", which is the most visible to runners and the least
  data-sensitive. Then Apple Health and Health Connect writes, then reads.

Next step: a short design discussion (as for §11 and §12), then an implementation plan carried out with a
separate agent per task.
