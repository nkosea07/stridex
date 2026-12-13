# Unified wallet design

**Date:** 2026-12-13
**Status:** Approved; not yet implemented

## Problem

The web (`/tickets`) and mobile (`app/tickets.tsx`) wallets only hold event tickets, shown as a plain list. A
person's other entry credentials live elsewhere: race check-in codes are on the registration screens, and gate
passes are shared by admins outside the platform. People expect one place, which looks and behaves like Apple
Wallet or Google Wallet, and they expect to be able to put passes into those phone wallets.

## Decisions

- **Contents:** platform passes only. These are event tickets, gate passes and race entries. Bank and payment
  cards are out of scope. Only a card's issuing bank can provision a payable card into Apple Pay or Google Pay,
  and storing card numbers would bring the platform under PCI DSS.
- **Phone wallets:** build both "Add to Apple Wallet" and "Add to Google Wallet". Each stays hidden until its
  credentials are configured on the server.
- **Gate passes:** a gate pass appears in a person's wallet when its `holderEmail` matches their verified
  account email. Passes without an email, or for an unverified email, keep working as they do today.
- **Architecture:** one server-built wallet feed (approach A). The alternatives were each client assembling
  passes itself, which duplicates logic, and exporting to phone wallets only, which shows nothing until the
  accounts exist.

## Backend

There are no new tables or migrations. `service/wallet/WalletService` builds passes from existing data:

| Kind | Source | Included when |
| --- | --- | --- |
| `TICKET` | `TicketRepository.findActiveForHolder` | not void; event not more than 12 hours past its end |
| `GATE_PASS` | gate passes with `holderEmail` equal to the account email | account email verified; pass `ACTIVE`; still valid |
| `RACE_ENTRY` | the caller's registrations | `CheckInQr.available(participant)` |

`WalletPassDto` fields:
- `id` and `kind`
- `title`, plus `subtitle` (ticket type, pass kind, or category and bib)
- `startsAt`, `endsAt`, `timezone` and `place`
- `holderName` and `status`
- `details`: label and value rows
- `accent`: from the event category, or fixed per kind
- `appleWallet` and `googleWallet`: booleans that are true only when that export is configured

Endpoints. All of them are signed-in only and return only the caller's own passes; anything else is 404:
- `GET /wallet/passes`: the list, upcoming first.
- `GET /wallet/passes/{kind}/{id}/code`: `{ code, imagePngBase64 }`. The code is the existing signed ticket or
  pass code, or the race check-in code.
- `GET /wallet/passes/{kind}/{id}/apple`: `{ url }`, a short-lived download link.
- `GET /wallet/passes/{kind}/{id}/google`: `{ url }`, a "Save to Google Wallet" link.

`/ticketing/me/tickets` and its code endpoint stay for compatibility. Gate scanning and race check-in are
unchanged. The contract gains these endpoints and both clients are updated.

## Apple Wallet

- **Builder:** `AppleWalletPassBuilder` produces an `eventTicket` pass. It contains `pass.json` (title, date,
  place, holder, accent colour, and a QR barcode with the same signed code), the icon and logo images, and
  `manifest.json` with SHA-1 hashes.
- **Signing:** a detached PKCS#7 signature over the manifest, made with the Pass Type ID certificate plus
  Apple's WWDR intermediate certificate. This adds `org.bouncycastle:bcpkix-jdk18on` at a release that is at
  least 14 days old.
- **Delivery:** `/apple` returns a link to `GET /wallet/apple-pass/{token}`. The token is HMAC-signed, binds
  the user, pass kind and pass id, and expires after 5 minutes. The client opens it in Safari, and iOS adds the
  pass to Wallet itself, so no native module is needed. The route is anonymous but only accepts a valid,
  unexpired token. It is deliberately not under `/public`, which must stay free of personal details, because the
  pass contains the holder's name. It is rate-limited, and the token is never logged.
- **Configuration:** `APPLE_WALLET_PASS_TYPE_ID`, `APPLE_WALLET_TEAM_ID`, `APPLE_WALLET_CERTIFICATE` (base64
  PKCS#12), `APPLE_WALLET_CERTIFICATE_PASSWORD` and `APPLE_WALLET_WWDR_CERTIFICATE`.

## Google Wallet

- **Builder:** `GoogleWalletLinkBuilder` signs a JWT with RS256 using the service-account key and the existing
  JJWT library. It uses `iss` = service-account email, `aud` = `google`, `typ` = `savetowallet`. The payload
  defines an `eventTicketObject` (with its class) for tickets, and generic objects for gate passes and race
  entries, all carrying the same QR code. The link is `https://pay.google.com/gp/v/save/{jwt}`.
- **Configuration:** `GOOGLE_WALLET_ISSUER_ID` and `GOOGLE_WALLET_SERVICE_ACCOUNT_KEY` (JSON).
- **Production checks:** each export is enabled only when all of its settings are present. Production
  validation fails if an export is only partly configured.

## Clients

- **Design:**
  - Stacked cards in the style of Apple Wallet. Each card has a coloured gradient header (the accent), a kind
    icon, the title, the date in the event's time zone, and a status chip.
  - Tapping a card lifts it into the full pass: a large white QR panel, the holder, the detail rows, and a
    brightness hint.
  - The official "Add to Apple Wallet" and "Add to Google Wallet" badges sit below the QR when configured. On a
    phone only the one that suits the platform shows; the web shows both.
  - Upcoming passes come first, then a collapsed Past section.
- **Mobile:**
  - Cards animate with React Native `Animated`; there is no new dependency.
  - `lib/ticketWallet.ts` is widened to cache every pass kind and its QR image, per account. The cache is
    cleared on sign-out, so all passes open offline at the gate.
  - "My tickets" becomes "Wallet".
- **Web:** `/tickets` becomes `/wallet`, with a redirect from the old path. The stack uses CSS transforms, and
  the full pass opens in a dialog.
- **Accessibility:**
  - The stack is a labelled list of buttons, and the open pass has a heading and a QR description.
  - Animations are skipped when the device's reduced-motion setting is on.
  - Text contrast is checked against every gradient in light and dark mode.
- **Translations:** all new text is in all eight locales.

## Behaviour and errors

- A pass saved to Apple or Google Wallet is a static copy. After a reissue or revocation it keeps the old code,
  and the gate shows "Old code". The in-app wallet always shows the current code and prompts the person to
  re-add the pass. Live pass updates (Apple's pass web service, Google object updates) are deferred.
- When an export is not configured, its buttons are hidden and its endpoint returns 404.
- A signing failure returns 503 `WALLET_EXPORT_UNAVAILABLE`.
- An expired download link returns 410 with a "try again from the app" message.

## Testing

- **Backend:**
  - Each kind appears only for its owner.
  - Gate passes appear only for a verified matching email.
  - Race entries appear only when check-in is available.
  - The `.pkpass` manifest hashes match, and its signature verifies against a test certificate generated in the
    test.
  - The Google JWT verifies with a test key and carries the right code.
  - Download tokens expire and cannot open another person's pass.
  - Partly configured exports fail production validation.
- **Web and mobile:**
  - The stack and the open pass render.
  - The offline cache covers every kind.
  - Phone-wallet buttons are hidden when not configured.
  - The old `/tickets` path redirects.
- **Manual:** a real "Add to Wallet" needs the Apple Developer and Google Wallet issuer accounts. The setup
  steps go into `docs/pilot-operations-runbook.md`.
