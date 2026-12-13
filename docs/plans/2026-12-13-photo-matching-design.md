# Race photo matching design (bib and face)

**Date:** 2026-12-13
**Status:** Direction agreed with the owner; open decisions listed below; not yet implemented

## Goal

Official race photographers upload photos, and the platform delivers each photo to the runners in it. Runners
don't have to do anything on race day. Matching uses the bib number for everyone, and adds face matching only
for runners who have explicitly opted in.

## What exists today

- **Race media module:** upload, moderation (`PENDING` → approve or reject), a non-person publication
  attestation, thumbnails, and S3 or MinIO storage (`RaceMedia`, `MediaServiceImpl`, the `/races/{raceId}/media`
  endpoints).
- **Photo consent:** a per-registration media consent setting
  (`/participants/my-registrations/{participantId}/media-consent`).
- **Notifications:** push, email and WhatsApp, each sent according to the user's preferences.
- **Privacy tools:** data export, consent records and account deletion.
- **Limitation:** `RaceMedia` links a photo to a single `participant`, so one photo can't belong to several
  runners.

## Flow

1. **Photographers upload.** A per-race Photographer staff role (an assignment, like officials and volunteers)
   lets official photographers bulk-upload photos from the web, or from the mobile app on the course.
2. **The photo is processed.** Each uploaded photo goes through two steps:
   - **Bib matching:** text recognition reads the visible bib numbers. Each number is matched to the runner
     registered under it in that race. No biometric processing is involved.
   - **Face matching:** faces are compared only against the face data of runners in the same race who opted in.
     That face data comes from their profile photo and, optionally, an uploaded selfie.
3. **The two results are combined into a decision:**

| Bib | Face | Result |
| --- | --- | --- |
| Matches | Same runner | Delivered automatically (high confidence) |
| Matches | Not checked or no match | Delivered |
| Not readable | Strong match for an opted-in runner | Delivered |
| Weak or conflicting | Weak or conflicting | Sent to a review queue; never guessed |

4. **Photos are delivered.**
   - Matched photos appear in the runner's "My photos" on web and mobile.
   - The runner gets one notification per batch ("We found 14 photos of you"), through their chosen channels.
   - A runner can hide or remove any photo of themselves.
5. **The public gallery** only shows photos that pass the existing moderation. A photo is kept out if any tagged
   runner has opted out of public photos.

## Data protection

This follows Zimbabwe's Cyber and Data Protection Act, South Africa's POPIA and the EU GDPR.

- **Explicit, separate opt-in.** Bib-photo delivery uses the existing media consent. Face matching is a
  separate opt-in that starts unticked and is explained in plain words. A profile photo never counts as
  consent to face matching.
- **Only opted-in runners are matched.** Faces of everyone else (other runners, spectators, bystanders) are
  never compared, stored or turned into face data.
- **Delete at any time.** Turning face matching off deletes that runner's face data immediately. The face data
  is included in data exports and deleted with the account.
- **Retention.** Face data is deleted a fixed period after each race (proposed: 30 days). The only exception is
  a runner who chooses "keep matching me at future races", which they can withdraw at any time.
- **Minors.** Under-18s are excluded from face matching unless a parent or guardian consents. Bib matching
  still works for them.
- **Safeguards:**
  - face data is stored encrypted;
  - every match and every review decision is audit-logged;
  - a data protection impact assessment is done before launch;
  - a data processing agreement is signed if an outside provider is used.

## Data model changes (outline)

- **A photo-to-runner link table** replaces the single `participant` on `RaceMedia`. Each link records the
  source (`BIB`, `FACE`, `BOTH`, `MANUAL`), the confidence and the review state.
- **A face enrolment table** holds each runner's encrypted face data. Each record has its source (profile photo
  or selfie), consent timestamp, scope (one race or future races) and expiry.
- **A consent record** for face matching, separate from media consent, with a timestamp and a withdrawal
  timestamp.
- **A processing job table** tracks uploaded photos through text recognition and face matching, so
  bulk uploads are processed in the background and recover after restarts. It follows the `import_jobs`
  pattern.

## Open decisions

1. **Face-matching technology.** Either an open-source model run on our own servers, so face data never leaves
   the platform (best for privacy and data residency), or a cloud service such as AWS Rekognition, which is
   quicker to start but sends face data to the provider, possibly outside Zimbabwe.
2. **Bib text recognition.** An open-source engine on our own servers, or a cloud service.
3. **Retention.** The retention period for face data, and the default for "keep matching me at future races".
4. **Review.** Who reviews uncertain matches: photographers, organisers, or both.
5. **Guardian consent.** How guardian consent for minors is collected and recorded.

## Next steps

Resolve the open decisions, then turn this into an implementation plan in the same format as
`docs/plans/2026-12-13-unified-wallet-implementation.md`. Carry it out with a separate agent per task, as for
the wallet.
