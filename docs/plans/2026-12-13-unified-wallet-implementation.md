# Unified Wallet Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use subagent-driven-development (recommended) or executing-plans to work through this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking. Commit only when the user asks; this repository does not commit or push without an explicit request.

**Goal:** Replace the ticket-only wallet on web and mobile with one Apple/Google-Wallet-style wallet holding event tickets, gate passes and race entries, with optional "Add to Apple Wallet" and "Add to Google Wallet" exports.

**Architecture:** The server builds every pass a person holds into one `WalletPassDto` feed (`/wallet/passes`). Both clients draw the same card stack from it and fetch each QR from `/wallet/passes/{kind}/{passId}/code`. Apple passes are signed `.pkpass` files delivered through a short-lived signed download link. Google passes are signed "Save to Google Wallet" JWT links. Each export is switched on only when its credentials are configured.

**Tech stack:**
- **Backend:** Spring Boot 3.5 (Java 17), JPA, Flyway, JJWT (already present), BouncyCastle `bcpkix-jdk18on` 1.87 (new), zxing (present).
- **Web:** React Router 7, SWR, shadcn ui, i18next.
- **Mobile:** Expo / React Native, `Animated`, AsyncStorage.
- **Shared:** `@race-tracker/contracts`.

**Design:** `docs/plans/2026-12-13-unified-wallet-design.md`

**Deviation from the design:** the design says "no migrations". Task 2 adds one re-runnable index migration (V65; V64 was taken by the opt-in location sharing change), because gate passes are now looked up by holder email and the engineering standards require an index for every query path.

---

## Phase overview

Each phase ends with working, verifiable software:

| Phase | Delivers | Tasks |
| --- | --- | --- |
| 1 | Backend wallet feed and code endpoint | 1–6 |
| 2 | Web wallet (`/wallet`, card stack, `/tickets` redirect) | 7–10 |
| 3 | Mobile wallet (card stack, offline cache for every kind) | 11–14 |
| 4 | Apple Wallet export (hidden until configured) | 15–20 |
| 5 | Google Wallet export (hidden until configured) | 21–24 |
| 6 | Full verification, docs and runbook | 25 |

## File map

**Backend: create**
- `apps/backend/src/main/resources/db/migration/V65__gate_pass_holder_email_index.sql`: index for the gate-pass email lookup.
- `apps/backend/src/main/java/com/racetracker/dto/wallet/WalletPassDto.java`, `WalletPassDetailDto.java`, `WalletPassCodeDto.java`, `WalletLinkDto.java`: response shapes.
- `apps/backend/src/main/java/com/racetracker/service/wallet/WalletPassKind.java`: `TICKET`, `GATE_PASS`, `RACE_ENTRY`.
- `apps/backend/src/main/java/com/racetracker/service/wallet/WalletAccent.java`: accent colours.
- `apps/backend/src/main/java/com/racetracker/service/wallet/WalletService.java`: builds the feed and owns the ownership checks.
- `apps/backend/src/main/java/com/racetracker/service/wallet/WalletPass.java`: internal pass model shared by the feed and the exporters (title, times, code and so on).
- `apps/backend/src/main/java/com/racetracker/service/wallet/WalletDownloadTokens.java`: HMAC download tokens (Phase 4).
- `apps/backend/src/main/java/com/racetracker/service/wallet/AppleWalletPassBuilder.java` (Phase 4).
- `apps/backend/src/main/java/com/racetracker/service/wallet/GoogleWalletLinkBuilder.java` (Phase 5).
- `apps/backend/src/main/java/com/racetracker/controller/WalletController.java`.
- Tests: `apps/backend/src/test/java/com/racetracker/service/wallet/WalletServiceTest.java`, `WalletDownloadTokensTest.java`, `AppleWalletPassBuilderTest.java`, `GoogleWalletLinkBuilderTest.java`.

**Backend: modify**
- `repository/EventGatePassRepository.java`: `findActiveForHolderEmail`.
- `config/RaceTrackerProperties.java`: `Wallet` settings (Phases 4 and 5).
- `config/SecurityConfig.java`: anonymous `/wallet/apple-pass/**` (Phase 4).
- `config/ProductionConfigurationValidator.java`: refuse partly configured exports (Phases 4 and 5).
- `security/RequestRateLimiter.java`: `checkWalletDownload` (Phase 4).
- `src/main/resources/application.yml`: wallet settings.
- `src/main/resources/messages.properties`: pass labels for the Apple and Google files.
- `pom.xml`: `bcpkix-jdk18on` 1.87.

**Contract:** `packages/contracts/contract.json`, `index.js` and `index.d.ts` gain `walletPasses`, `walletPassCode`, `walletPassApple`, `walletPassGoogle` and `walletApplePassDownload`.

**Web**
- Create:
  - `src/components/wallet/WalletCard.tsx`
  - `src/components/wallet/WalletPassDialog.tsx`
  - `src/components/wallet/AddToWalletButtons.tsx`
  - `src/pages/WalletPage.tsx`
  - `src/lib/wallet.ts`
  - `app/routes/wallet.tsx`
  - `src/i18n/locales/<8 locales>/wallet.json`
  - `src/test/wallet.test.tsx`
- Modify:
  - `app/routes.ts`; `app/routes/tickets.tsx` becomes a redirect
  - `src/lib/api.ts`, `src/types/index.ts`
  - `src/components/tickets/PublicShell.tsx`, `src/components/layout/UserLayout.tsx`
  - `src/lib/returnPath.ts`, `src/pages/TicketOrderPage.tsx`
  - the `nav.json` files
- Delete: `src/pages/MyTicketsPage.tsx`, and move its test cases into `wallet.test.tsx`.

**Mobile**
- Create:
  - `lib/walletCache.ts` (replaces `lib/ticketWallet.ts`)
  - `components/WalletCard.tsx`
  - `app/wallet.tsx`
  - `app/pass/[kind]/[id].tsx`
  - `tests/wallet.test.mjs`
- Modify:
  - `lib/api.ts`, `types/index.ts`
  - `store/auth.ts` (clear the cache on sign-out)
  - `app/_layout.tsx`, `app/(tabs)/profile.tsx`
  - `lib/locales/<8>/mobile.json`, `README.md`
- Delete:
  - `app/tickets.tsx`, `app/ticket/[id].tsx`, `lib/ticketWallet.ts`
  - `tests/ticketing.test.mjs`: keep only its `gateScan` cases; the wallet cases move to `wallet.test.mjs`.

**Docs:** `docs/pilot-operations-runbook.md` (Apple and Google setup), `apps/backend/README.md` (environment variables).

---

## Phase 1: Backend wallet feed

### Task 1: Response types and pass kinds

**Files:**
- Create: `apps/backend/src/main/java/com/racetracker/dto/wallet/WalletPassDto.java`
- Create: `apps/backend/src/main/java/com/racetracker/dto/wallet/WalletPassDetailDto.java`
- Create: `apps/backend/src/main/java/com/racetracker/dto/wallet/WalletPassCodeDto.java`
- Create: `apps/backend/src/main/java/com/racetracker/dto/wallet/WalletLinkDto.java`
- Create: `apps/backend/src/main/java/com/racetracker/service/wallet/WalletPassKind.java`
- Create: `apps/backend/src/main/java/com/racetracker/service/wallet/WalletAccent.java`
- Create: `apps/backend/src/main/java/com/racetracker/service/wallet/WalletPass.java`

- [ ] **Step 1: Create the DTOs**

```java
package com.racetracker.dto.wallet;

import java.time.OffsetDateTime;
import java.util.List;

public record WalletPassDto(
    String id,
    String kind,
    String title,
    String subtitle,
    OffsetDateTime startsAt,
    OffsetDateTime endsAt,
    String timezone,
    String place,
    String holderName,
    String status,
    List<WalletPassDetailDto> details,
    String accent,
    String eventId,
    String raceId,
    boolean appleWallet,
    boolean googleWallet
) {
}
```

```java
package com.racetracker.dto.wallet;

public record WalletPassDetailDto(String key, String value) {
}
```

`key` is a stable identifier that the clients translate: `ticketType`, `zones`, `passKind`, `organisation`, `vehicle`, `category`, `bib`. The backend never sends display labels.

```java
package com.racetracker.dto.wallet;

public record WalletPassCodeDto(String id, String kind, String code, String imagePngBase64) {
}
```

```java
package com.racetracker.dto.wallet;

public record WalletLinkDto(String url) {
}
```

- [ ] **Step 2: Create the kind enum and the internal pass model**

```java
package com.racetracker.service.wallet;

import java.util.Locale;
import java.util.Optional;

public enum WalletPassKind {
    TICKET, GATE_PASS, RACE_ENTRY;

    public static Optional<WalletPassKind> parse(String value) {
        if (value == null) return Optional.empty();
        try {
            return Optional.of(valueOf(value.trim().toUpperCase(Locale.ROOT).replace('-', '_')));
        } catch (IllegalArgumentException ex) {
            return Optional.empty();
        }
    }
}
```

```java
package com.racetracker.service.wallet;

import com.racetracker.dto.wallet.WalletPassDetailDto;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public record WalletPass(
    WalletPassKind kind,
    UUID id,
    String title,
    String subtitle,
    OffsetDateTime startsAt,
    OffsetDateTime endsAt,
    String timezone,
    String place,
    String holderName,
    String status,
    List<WalletPassDetailDto> details,
    String accent,
    UUID eventId,
    UUID raceId,
    String code
) {
}
```

- [ ] **Step 3: Create the accent palette**

```java
package com.racetracker.service.wallet;

import java.util.List;

public final class WalletAccent {

    private static final List<String> CATEGORY_PALETTE = List.of(
        "#7C3AED", "#0F766E", "#B45309", "#BE123C", "#1D4ED8", "#047857", "#9333EA", "#C2410C"
    );
    public static final String GATE_PASS = "#334155";
    public static final String RACE_ENTRY = "#0E7490";

    private WalletAccent() {
    }

    public static String forCategory(String categoryCode) {
        if (categoryCode == null || categoryCode.isBlank()) return CATEGORY_PALETTE.get(0);
        return CATEGORY_PALETTE.get(Math.floorMod(categoryCode.hashCode(), CATEGORY_PALETTE.size()));
    }
}
```

All palette colours keep white text at a contrast ratio of 4.5:1 or more. Check this in Task 8 Step 4.

- [ ] **Step 4: Compile**

Run: `cd apps/backend && mvn -B -q -DskipTests compile`
Expected: BUILD SUCCESS with no output.

### Task 2: Gate-pass lookup by verified email

**Files:**
- Create: `apps/backend/src/main/resources/db/migration/V65__gate_pass_holder_email_index.sql`
- Modify: `apps/backend/src/main/java/com/racetracker/repository/EventGatePassRepository.java`

- [ ] **Step 1: Write the migration.** It must be re-runnable (enforced by `FlywayMigrationSafetyTest`), and `CONCURRENTLY` is not allowed.

```sql
CREATE INDEX IF NOT EXISTS idx_event_gate_passes_holder_email
    ON event_gate_passes (lower(holder_email))
    WHERE holder_email IS NOT NULL AND status = 'ACTIVE';
```

- [ ] **Step 2: Add the repository query**

```java
@Query("""
    select p from EventGatePass p join fetch p.event
    where lower(p.holderEmail) = lower(:email)
      and p.status = com.racetracker.model.EventGatePass.Status.ACTIVE
      and p.validUntil > :now
    order by p.validFrom asc
""")
List<EventGatePass> findActiveForHolderEmail(@Param("email") String email, @Param("now") OffsetDateTime now);
```

Add the `List`, `OffsetDateTime`, `Query` and `Param` imports if missing.

- [ ] **Step 3: Run the migration safety tests**

Run: `cd apps/backend && mvn -B -q -Dtest='FlywayMigrationSafetyTest' test`
Expected: PASS. The Postgres re-run test needs `FLYWAY_TEST_*` variables; it is skipped locally and runs in CI.

### Task 3: WalletService feed (test first)

**Files:**
- Create: `apps/backend/src/main/java/com/racetracker/service/wallet/WalletService.java`
- Test: `apps/backend/src/test/java/com/racetracker/service/wallet/WalletServiceTest.java`

- [ ] **Step 1: Write the failing tests.** Follow the Mockito setup in `src/test/java/com/racetracker/service/TicketOrderServiceTest.java`. Mock `TicketRepository`, `EventGatePassRepository`, `ParticipantRepository` and `TicketingAccessGuard`. Construct a real `TicketCredentials` from `RaceTrackerProperties` and a test secret.

```java
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class WalletServiceTest {

    private static final String EMAIL = "fan@example.com";
    private static final OffsetDateTime NOW = OffsetDateTime.parse("2027-01-20T08:00:00Z");

    @Mock TicketRepository ticketRepository;
    @Mock EventGatePassRepository passRepository;
    @Mock ParticipantRepository participantRepository;
    @Mock TicketingAccessGuard accessGuard;

    private TicketCredentials credentials;
    private WalletService service;
    private User user;
    private TicketedEvent event;

    @BeforeEach
    void setUp() {
        RaceTrackerProperties properties = new RaceTrackerProperties();
        credentials = new TicketCredentials(properties, "a-test-jwt-secret-that-is-long-enough-for-hmac");
        service = new WalletService(ticketRepository, passRepository, participantRepository, accessGuard, credentials,
            Clock.fixed(NOW.toInstant(), ZoneOffset.UTC), () -> false, () -> false);
        user = User.builder().id(UUID.randomUUID()).email(EMAIL).firstName("Ada").lastName("Fan").emailVerified(true).build();
        event = TicketedEvent.builder().id(UUID.randomUUID()).name("Harare Jazz Night").timezone("Africa/Harare")
            .category(EventCategory.builder().code("MUSIC").name("Music").build())
            .venueName("Harare Gardens").city("Harare")
            .startsAt(NOW.plusDays(1)).endsAt(NOW.plusDays(1).plusHours(6)).build();
        when(accessGuard.requireActor(EMAIL)).thenReturn(user);
        when(ticketRepository.findActiveForHolder(user.getId())).thenReturn(List.of());
        when(passRepository.findActiveForHolderEmail(EMAIL, NOW)).thenReturn(List.of());
        when(participantRepository.findByUserIdOrderByRegisteredAtDesc(user.getId())).thenReturn(List.of());
    }

    @Test
    void listsTicketsGatePassesAndRaceEntriesSoonestFirst() { /* arrange one of each, assert kinds and order */ }

    @Test
    void hidesGatePassesUntilTheAccountEmailIsVerified() {
        user.setEmailVerified(false);
        assertThat(service.passes(EMAIL)).isEmpty();
        verify(passRepository, never()).findActiveForHolderEmail(any(), any());
    }

    @Test
    void skipsEndedEventsAndRaceEntriesThatCannotCheckIn() { /* event ended 13h ago; participant WITHDRAWN */ }

    @Test
    void returnsTheCodeOnlyForTheCallersOwnPass() { /* other holder's ticket -> ResourceNotFoundException; own ticket code verifies */ }

    @Test
    void gatePassCodeRequiresAMatchingVerifiedEmail() { /* holderEmail other@example.com -> not found */ }

    @Test
    void raceEntryCodeIsTheCheckInContent() { /* equals CheckInQr.content(participantId) */ }
}
```

Write each `/* … */` body in full, with these exact assertions:
- **List order:** `passes(EMAIL)` is sorted by `startsAt` ascending.
- **Ticket kind:** `kind` is `"TICKET"`.
- **Ticket accent:** `accent` equals `WalletAccent.forCategory("MUSIC")`.
- **Detail keys:** `details` contains key `ticketType`.
- **Export flags:** `appleWallet` and `googleWallet` are false.
- **Ended events:** a ticket whose event ended 13 hours ago is excluded.
- **Race entries:** an entry whose race is `COMPLETED` is excluded.
- **Foreign pass:** `code(EMAIL, "TICKET", foreignTicketId)` throws `ResourceNotFoundException`.
- **Own ticket code:** `code(EMAIL, "TICKET", ownTicketId).code()` passes `credentials.verify(...)`.
- **Gate pass with another email:** a gate pass whose `holderEmail` is `other@example.com` throws `ResourceNotFoundException`.
- **Race entry code:** a race entry returns `CheckInQr.content(participantId)`.
- **Unknown kind:** an unknown kind string (`"BANK_CARD"`) throws `ResourceNotFoundException`.

- [ ] **Step 2: Run the tests and watch them fail**

Run: `cd apps/backend && mvn -B -q -Dtest=WalletServiceTest test`
Expected: compilation failure, because `WalletService` doesn't exist yet.

- [ ] **Step 3: Implement `WalletService`**

```java
package com.racetracker.service.wallet;

@Service
public class WalletService {

    private static final Duration KEEP_AFTER_END = Duration.ofHours(12);
    private static final int QR_SIZE = 360;

    private final TicketRepository ticketRepository;
    private final EventGatePassRepository passRepository;
    private final ParticipantRepository participantRepository;
    private final TicketingAccessGuard accessGuard;
    private final TicketCredentials credentials;
    private final Clock clock;
    private final BooleanSupplier appleEnabled;
    private final BooleanSupplier googleEnabled;

    // Spring constructor: Clock.systemUTC(); the two suppliers come from the exporters in
    // Phases 4 and 5. Until then, use () -> false.

    @Transactional(readOnly = true)
    public List<WalletPassDto> passes(String actorEmail) {
        User user = accessGuard.requireActor(actorEmail);
        OffsetDateTime now = OffsetDateTime.now(clock);
        return collect(user, now).stream()
            .sorted(Comparator.comparing(WalletPass::startsAt))
            .map(this::toDto)
            .toList();
    }

    @Transactional(readOnly = true)
    public WalletPassCodeDto code(String actorEmail, String kind, UUID passId) {
        WalletPass pass = requireOwned(accessGuard.requireActor(actorEmail), kind, passId);
        return new WalletPassCodeDto(pass.id().toString(), pass.kind().name(), pass.code(),
            QrCodes.pngBase64(pass.code(), QR_SIZE));
    }

    @Transactional(readOnly = true)
    public WalletPass requireOwned(User user, String kind, UUID passId) {
        OffsetDateTime now = OffsetDateTime.now(clock);
        WalletPassKind parsed = WalletPassKind.parse(kind)
            .orElseThrow(() -> new ResourceNotFoundException("Pass not found"));
        return collect(user, now).stream()
            .filter(pass -> pass.kind() == parsed && pass.id().equals(passId))
            .findFirst()
            .orElseThrow(() -> new ResourceNotFoundException("Pass not found"));
    }

    private List<WalletPass> collect(User user, OffsetDateTime now) { /* tickets + gate passes + race entries */ }
}
```

Mapping rules inside `collect`:
- **Tickets**
  - Source: `ticketRepository.findActiveForHolder(user.getId())`. Keep those where `event.endsAt + 12h > now`.
  - Fields: `title` = event name; `subtitle` = ticket type name; times, time zone and place come from the event (`venueName, city`, with blanks dropped).
  - `status`: `CHECKED_IN` if `checkedInAt != null`, otherwise `VALID`.
  - `details`: `ticketType`, plus `zones` (comma-joined) when present.
  - `accent`: `WalletAccent.forCategory(event.getCategory().getCode())`.
  - `code`: `credentials.issue(CredentialKind.TICKET, ticket.getId(), event.getId(), ticket.getCredentialVersion())`.
- **Gate passes** (only when `Boolean.TRUE.equals(user.getEmailVerified())`)
  - Source: `passRepository.findActiveForHolderEmail(user.getEmail(), now)`.
  - Fields: `title` = event name; `subtitle` = the pass kind name (the client translates it); `startsAt`/`endsAt` = `validFrom`/`validUntil`; `timezone` = the event's time zone; `status` = `VALID`.
  - `details`: `passKind`, then `organisation`, `vehicle` and `zones` when present.
  - `accent`: `WalletAccent.GATE_PASS`.
  - `code`: `credentials.issue(CredentialKind.PASS, pass.getId(), event.getId(), pass.getCredentialVersion())`.
- **Race entries**
  - Source: `participantRepository.findByUserIdOrderByRegisteredAtDesc(user.getId())`, filtered with `CheckInQr.available(p)`.
  - Times: `startsAt` = `raceDate` at `startTime`, or `00:00` when the start time is null, in `ZoneId.of(race.getTimezone())`; `endsAt` = the start of the next day in that zone.
  - Fields: `title` = race name; `subtitle` = category name; `place` = city; `status`: `CHECKED_IN` if `checkedInAt != null`, otherwise `VALID`.
  - `details`: `category` and `bib`.
  - `accent`: `WalletAccent.RACE_ENTRY`; `raceId` = the race id.
  - `code`: `CheckInQr.content(p.getId())`.
  - **Bad time zones:** wrap `ZoneId.of` in a try/catch that falls back to UTC.

Holder name: the ticket's `holderName`, the gate pass's `holderName`, or the participant's `firstName lastName`.

- [ ] **Step 4: Run the tests**

Run: `cd apps/backend && mvn -B -q -Dtest=WalletServiceTest test`
Expected: 6 tests, 0 failures.

### Task 4: Controller and contract

**Files:**
- Create: `apps/backend/src/main/java/com/racetracker/controller/WalletController.java`
- Modify: `packages/contracts/contract.json`, `packages/contracts/index.js`, `packages/contracts/index.d.ts`

- [ ] **Step 1: Add the controller**

```java
@RestController
@RequestMapping("/v${racetracker.api.version}/wallet")
public class WalletController {

    private final WalletService walletService;

    public WalletController(WalletService walletService) {
        this.walletService = walletService;
    }

    @GetMapping("/passes")
    @PreAuthorize("isAuthenticated()")
    public List<WalletPassDto> passes(Authentication authentication) {
        return walletService.passes(authentication.getName());
    }

    @GetMapping("/passes/{kind}/{passId}/code")
    @PreAuthorize("isAuthenticated()")
    public WalletPassCodeDto code(@PathVariable String kind, @PathVariable UUID passId, Authentication authentication) {
        return walletService.code(authentication.getName(), kind, passId);
    }
}
```

- [ ] **Step 2: Add the contract endpoints.** In all three files, next to `myTicketCode`:

```json
"walletPasses": "/wallet/passes",
"walletPassCode": "/wallet/passes/:kind/:passId/code"
```

In `index.js`, add the same two keys. In `index.d.ts`, add `| 'walletPasses' | 'walletPassCode'` to `EndpointKey`.

- [ ] **Step 3: Validate the contract**

Run: `pnpm contracts:validate`
Expected: `Contract validation passed.`

### Task 5: Controller security test

**Files:**
- Test: `apps/backend/src/test/java/com/racetracker/controller/WalletControllerWebMvcTest.java`

- [ ] **Step 1: Write the test.** Follow `controller/TicketingPublicController` patterns, or `PaymentControllerWebMvcTest` for `@WebMvcTest` setup. Cases:
- an anonymous `GET /v1/wallet/passes` returns 401;
- `@WithMockUser("fan@example.com")` returns 200 with the mocked list;
- `GET /v1/wallet/passes/BANK_CARD/{uuid}/code` returns 404 when the service throws `ResourceNotFoundException`.

- [ ] **Step 2: Run it**

Run: `cd apps/backend && mvn -B -q -Dtest='WalletControllerWebMvcTest,ApiDtoContractTest' test`
Expected: PASS.

### Task 6: Phase 1 check

- [ ] Run: `cd apps/backend && mvn -B test` (stop the dev stack first; devtools restarts can crash it).
Expected: all tests pass (838 or more), BUILD SUCCESS.

---

## Phase 2: Web wallet

### Task 7: Types, API client and helpers

**Files:**
- Modify: `apps/web/src/types/index.ts`, `apps/web/src/lib/api.ts`
- Create: `apps/web/src/lib/wallet.ts`

- [ ] **Step 1: Types**

```ts
export type WalletPassKind = 'TICKET' | 'GATE_PASS' | 'RACE_ENTRY'

export interface WalletPass {
  id: string
  kind: WalletPassKind
  title: string
  subtitle: string | null
  startsAt: string
  endsAt: string
  timezone: string
  place: string | null
  holderName: string
  status: 'VALID' | 'CHECKED_IN'
  details: { key: string; value: string }[]
  accent: string
  eventId: string | null
  raceId: string | null
  appleWallet: boolean
  googleWallet: boolean
}

export interface WalletPassCode { id: string; kind: WalletPassKind; code: string; imagePngBase64: string }
```

- [ ] **Step 2: API client** (inside the existing `ticketingPublicApi`, or a new `walletApi`; prefer a new `walletApi`)

```ts
export const walletApi = {
  passes: () => fetchApi<WalletPass[]>(API_CONTRACT.endpoints.walletPasses),
  code: (kind: WalletPassKind, passId: string) =>
    fetchApi<WalletPassCode>(buildContractPath(API_CONTRACT.endpoints.walletPassCode, { kind, passId })),
}
```

- [ ] **Step 3: Helpers in `src/lib/wallet.ts`.** They are pure and tested in Task 10.

```ts
import type { WalletPass } from '@/types'

const KEEP_AFTER_END_MS = 12 * 60 * 60 * 1000

export function splitPasses(passes: WalletPass[], now = Date.now()) {
  const upcoming = passes.filter((pass) => Date.parse(pass.endsAt) + KEEP_AFTER_END_MS > now)
  const past = passes.filter((pass) => Date.parse(pass.endsAt) + KEEP_AFTER_END_MS <= now).reverse()
  return { upcoming, past }
}

export function passKey(pass: Pick<WalletPass, 'kind' | 'id'>) {
  return `${pass.kind}:${pass.id}`
}

export function accentGradient(accent: string) {
  return `linear-gradient(135deg, ${accent} 0%, color-mix(in srgb, ${accent} 70%, #020617) 100%)`
}
```

### Task 8: Card stack and pass dialog

**Files:**
- Create: `apps/web/src/components/wallet/WalletCard.tsx`, `WalletPassDialog.tsx`, `AddToWalletButtons.tsx`
- Create: `apps/web/src/pages/WalletPage.tsx`

- [ ] **Step 1: `WalletCard`.** It is a `<button>` with a coloured gradient header taken from `accentGradient(pass.accent)`. It shows:
- a kind icon from lucide: `Ticket` for tickets, `BadgeCheck` for gate passes, `Flag` for race entries;
- the title;
- the start time from `formatEventTime(pass.startsAt, pass.timezone)`;
- a status chip.

**Stacking:** each card after the first gets a `-mt-24` overlap on `sm:` screens and up. Hover or focus raises it with `translate-y-[-6px]` and a transition, with `motion-reduce:transition-none motion-reduce:transform-none`. The accessible name is `t('wallet:card.open', { kind, title, date })`.

- [ ] **Step 2: `WalletPassDialog`.** It opens with shadcn `Dialog`. A header band uses the same gradient and shows the title and subtitle. Below it:
- a white QR panel, loaded by `useSWR(['wallet-code', kind, id], …)`, with `alt={t('wallet:pass.codeAlt', { holder })}`;
- the holder;
- detail rows, each `t(\`wallet:details.${key}\`)` followed by the value, where `passKind` values are translated through `admin:ticketing.passKinds.<KIND>`;
- the brightness hint;
- `<AddToWalletButtons pass={pass} />`, which renders nothing until Phase 4.

- [ ] **Step 3: `WalletPage`.** Move the data loading from `MyTicketsPage.tsx` to `useSWR('wallet-passes', walletApi.passes)`. It renders `PublicShell` with the hero `t('wallet:title')`. Below that:
- the **Upcoming** stack, and a collapsible **Past** section (`<details>`);
- an empty state linking to `/events`;
- an error state with retry;
- a single `WalletPassDialog` driven by the selected pass.

- [ ] **Step 4: Contrast check.** For each colour in `WalletAccent.CATEGORY_PALETTE`, plus `#334155` and `#0E7490`, check white text with a WCAG contrast calculator. Each needs a ratio of 4.5:1 or more. Replace any colour that fails, in both `WalletAccent.java` and this note.

### Task 9: Routes, redirect, navigation and translations

**Files:**
- Create: `apps/web/app/routes/wallet.tsx` (`RequireAuthenticatedRoute` wrapping `WalletPage`)
- Modify:
  - `apps/web/app/routes/tickets.tsx`: becomes `export default function TicketsRoute() { return <Navigate to="/wallet" replace /> }`
  - `apps/web/app/routes.ts`: add `route('wallet', 'routes/wallet.tsx')` next to `tickets`
  - `PublicShell.tsx`, `UserLayout.tsx` and `TicketOrderPage.tsx`: `/tickets` becomes `/wallet`
  - `lib/returnPath.ts`: add `/^\/wallet$/`
- Create: `apps/web/src/i18n/locales/{en,af,fr,nd,pt,sn,sw,zu}/wallet.json`. The keys are: `title`, `subtitle`, `upcoming`, `past`, `empty`, `browse`, `loadFailed`, `retry`, `card.open`, `kinds.{TICKET,GATE_PASS,RACE_ENTRY}`, `status.{VALID,CHECKED_IN}`, `pass.codeAlt`, `pass.codeFailed`, `pass.brightness`, `pass.holder`, `details.{ticketType,zones,passKind,organisation,vehicle,category,bib}`, `add.apple`, `add.google`, `add.failed`, `add.reissued`.
- Modify `nav.json` in all 8 locales: rename the value of `myTickets` to "Wallet" (en) and its translations.
- Delete `apps/web/src/pages/MyTicketsPage.tsx`.

- [ ] **Step 1:** Make the edits above. The new namespace file is picked up by `src/i18n/resources.ts` automatically.
- [ ] **Step 2:** Run `pnpm i18n:check` and `pnpm --filter web lint && pnpm --filter web typecheck`. Expected: all pass.

### Task 10: Web tests

**Files:**
- Create: `apps/web/src/test/wallet.test.tsx`
- Modify: `apps/web/src/test/ticketing-public.test.tsx`: remove the MyTicketsPage case, which moves here.

- [ ] **Step 1: Write the tests.** Mock `@/lib/api` the way `ticketing-public.test.tsx` does. Cases:
1. `splitPasses` keeps an event that ended 11 hours ago as upcoming and moves one that ended 13 hours ago to past.
2. The page renders one card per pass, in the order the server sent them, with the accessible names from `wallet:card.open`.
3. Clicking a gate-pass card opens the dialog, fetches `walletApi.code('GATE_PASS', id)`, and shows the QR image with the translated pass kind.
4. Phone-wallet buttons are absent when `appleWallet` and `googleWallet` are false.
5. `/tickets` redirects to `/wallet`. Render `TicketsRoute` in a `MemoryRouter` with a probe route.

- [ ] **Step 2: Run the tests**

Run: `pnpm --filter web exec vitest run src/test/wallet.test.tsx src/test/ticketing-public.test.tsx`
Expected: all pass.

- [ ] **Step 3: Phase 2 check**

Run: `pnpm contracts:validate && pnpm i18n:check && pnpm --filter web lint && pnpm --filter web typecheck && pnpm --filter web test && pnpm --filter web build`
Expected: all pass.

---

## Phase 3: Mobile wallet

### Task 11: Types, API client and the widened offline cache

**Files:**
- Modify: `apps/mobile/types/index.ts` (add `WalletPass` and `WalletPassCode`, the same shapes as on web), `apps/mobile/lib/api.ts`
- Create: `apps/mobile/lib/walletCache.ts`
- Delete: `apps/mobile/lib/ticketWallet.ts`
- Modify: `apps/mobile/store/auth.ts`: `clearTicketWallets` becomes `clearWalletCaches`

- [ ] **Step 1: API methods**

```ts
async getWalletPasses(): Promise<WalletPass[]> {
  return this.request<WalletPass[]>(API_CONTRACT.endpoints.walletPasses);
}

async getWalletPassCode(kind: WalletPassKind, passId: string): Promise<WalletPassCode> {
  return this.request<WalletPassCode>(buildContractPath(API_CONTRACT.endpoints.walletPassCode, { kind, passId }));
}
```

Remove `getMyTickets` and `getMyTicketCode` once nothing references them.

- [ ] **Step 2: `walletCache.ts`.** It has the same structure as `ticketWallet.ts`:
- **Storage key:** `wallet_cache:<userId>`.
- **Images:** kept in `images: Record<string, string>`, keyed by `"<KIND>:<id>:<code>"`. A reissued code makes a new key, and keys that are no longer used are dropped on sync.
- **Functions:**
  - `readWallet(userId)`
  - `syncWallet(userId, { fetchPasses, fetchCode }, now)`: fetches codes in parallel only for upcoming passes without a cached image.
  - `passImage(wallet, pass)`
  - `splitPasses`
  - `clearWalletCaches()`: removes keys with the `wallet_cache:` prefix and also the old `ticket_wallet:` prefix, so phones upgrading from the previous build don't keep stale ticket data.
- **Cache key and reissues:** the cached entry needs the current code for the key, but the feed doesn't include codes. Store a `codes: Record<passKey, string>` map as well. On sync, re-fetch a pass's code only when it's missing. Each sync also re-checks the code of every upcoming pass with one request per pass, so reissues are picked up.
- **Request cap:** to keep sync to one request per pass, cap parallel requests at 6.

- [ ] **Step 3: Tests.** Port `tests/ticketing.test.mjs`'s wallet cases into `tests/wallet.test.mjs` against `walletCache.ts`:
- all three kinds are cached;
- reissued codes are replaced;
- the old cache survives when the phone is offline;
- `clearWalletCaches` removes both prefixes and keeps unrelated keys;
- corrupt data is ignored;
- `splitPasses` splits upcoming and past correctly.

Keep the `gateScan` cases in `tests/ticketing.test.mjs`.

Run: `pnpm --dir apps/mobile test`
Expected: all pass.

### Task 12: Card component and screens

**Files:**
- Create: `apps/mobile/components/WalletCard.tsx`, `apps/mobile/app/wallet.tsx`, `apps/mobile/app/pass/[kind]/[id].tsx`
- Delete: `apps/mobile/app/tickets.tsx`, `apps/mobile/app/ticket/[id].tsx`

- [ ] **Step 1: `WalletCard`.** A `Pressable` with a solid accent background (React Native has no CSS gradients, and `expo-linear-gradient` is not installed, so don't add it). It has a darker bottom band using `rgba(2,6,23,0.25)`. It shows:
- a kind icon from Ionicons: `ticket-outline` for tickets, `id-card-outline` for gate passes, `flag-outline` for race entries;
- the title in white, 18px bold;
- the date from `formatEventTime`;
- a status chip;
- a "saved on this phone" icon when the image is cached.

**Stacking:** cards overlap through a negative `marginTop` of -110 on every card after the first. A press runs an `Animated.spring` lift on `translateY` before navigating. Skip the animation when `AccessibilityInfo.isReduceMotionEnabled()` resolves true.

- [ ] **Step 2: `app/wallet.tsx`.** It replaces `tickets.tsx` with the same focus, sync, pull-to-refresh and offline-banner logic, using `walletCache`. A card press pushes `/pass/${kind}/${id}`.

- [ ] **Step 3: `app/pass/[kind]/[id].tsx`.** It replaces `ticket/[id].tsx`:
- a header band in the accent colour;
- the white QR card with the cached image;
- the holder and the translated detail rows;
- the brightness hint;
- the `AddToWalletButton` slot for Phase 4, which renders `null` for now.

- [ ] **Step 4: Navigation**
- `app/_layout.tsx`: replace the `tickets` and `ticket/[id]` stack screens with `wallet` (title `t('mobile:wallet.title')`) and `pass/[kind]/[id]` (title `t('mobile:wallet.passTitle')`).
- `app/(tabs)/profile.tsx`: the menu item becomes `{ icon: 'wallet-outline', label: t('mobile:wallet.title'), onPress: () => router.push('/wallet') }`.

### Task 13: Mobile translations

**Files:**
- Modify: `apps/mobile/lib/locales/{en,af,fr,nd,pt,sn,sw,zu}/mobile.json`

- [ ] **Step 1:** Add a `wallet` section. Reuse the wording of the existing `tickets` section where it fits, rename "tickets" to "passes" where it covers all kinds, and add the `kinds`, `details` and `add` keys used on web. Remove the `tickets` section once nothing references it; check with `grep -rn "mobile:tickets\." apps/mobile`.
- [ ] **Step 2:** Run a key-and-placeholder parity check against `en`, the same one used in the slice 4 work, then `pnpm i18n:check`.

### Task 14: Phase 3 check

- [ ] Run: `pnpm --dir apps/mobile lint && pnpm --dir apps/mobile exec tsc --noEmit && pnpm --dir apps/mobile test && pnpm contracts:validate`
Expected: all pass. Update `apps/mobile/README.md`: the feature list and project structure say "Wallet" instead of "My tickets".

---

## Phase 4: Apple Wallet export

### Task 15: Dependency and settings

**Files:**
- Modify: `apps/backend/pom.xml`, `config/RaceTrackerProperties.java`, `src/main/resources/application.yml`

- [ ] **Step 1: Add BouncyCastle** next to the existing `jjwt` dependencies. Version 1.87 was published on 2026-11-11, which satisfies the 14-day rule.

```xml
<dependency>
    <groupId>org.bouncycastle</groupId>
    <artifactId>bcpkix-jdk18on</artifactId>
    <version>1.87</version>
</dependency>
```

- [ ] **Step 2: Add the settings**

```java
private Wallet wallet = new Wallet();

@Getter
@Setter
public static class Wallet {
    private int downloadLinkMinutes = 5;
    private Apple apple = new Apple();
    private Google google = new Google();
}

@Getter
@Setter
public static class Apple {
    private String passTypeId;
    private String teamId;
    private String certificate;          // base64 PKCS#12 holding the Pass Type ID certificate and its key
    private String certificatePassword;
    private String wwdrCertificate;      // base64 DER or PEM of Apple WWDR G4
    private String organizationName = "Race Tracker";

    public boolean isConfigured() {
        return hasText(passTypeId) && hasText(teamId) && hasText(certificate) && hasText(wwdrCertificate);
    }

    public boolean isPartlyConfigured() {
        return !isConfigured() && (hasText(passTypeId) || hasText(teamId) || hasText(certificate) || hasText(wwdrCertificate));
    }
}
```

The name `Apple` already exists for push settings (`Push.Apns`). This one is `Wallet.Apple`, so they don't collide. Add a static `hasText` helper, or use `org.springframework.util.StringUtils.hasText`.

```yaml
racetracker:
  wallet:
    download-link-minutes: 5
    apple:
      pass-type-id: ${APPLE_WALLET_PASS_TYPE_ID:}
      team-id: ${APPLE_WALLET_TEAM_ID:}
      certificate: ${APPLE_WALLET_CERTIFICATE:}
      certificate-password: ${APPLE_WALLET_CERTIFICATE_PASSWORD:}
      wwdr-certificate: ${APPLE_WALLET_WWDR_CERTIFICATE:}
    google:
      issuer-id: ${GOOGLE_WALLET_ISSUER_ID:}
      service-account-key: ${GOOGLE_WALLET_SERVICE_ACCOUNT_KEY:}
```

- [ ] **Step 3: Production validation.** In `ProductionConfigurationValidator`, throw `IllegalStateException("Apple Wallet is partly configured: set all APPLE_WALLET_* variables or none")` when `isPartlyConfigured()` is true. Do the same for Google in Task 21. Add cases to `ProductionConfigurationValidatorTest`.

### Task 16: Download tokens (test first)

**Files:**
- Create: `service/wallet/WalletDownloadTokens.java`
- Test: `service/wallet/WalletDownloadTokensTest.java`

- [ ] **Step 1: Failing tests**
- an issued token verifies within 5 minutes and returns `(userId, kind, passId)`;
- it returns empty after expiry, using an injected `Clock` moved forward by 6 minutes;
- it returns empty after any byte changes;
- it returns empty for an empty string or a string over 300 characters.

- [ ] **Step 2: Implement it.**
- **Format:** `base64url(userId|kind|passId|expiresEpochSeconds) + "." + base64url(HMAC-SHA256)`.
- **Key:** `SHA-256("wallet-download|" + jwtSecret)`, injected as `@Value("${jwt.secret:}")`. This is the same fallback approach `TicketCredentials` uses.
- **Comparison:** compare signatures with `MessageDigest.isEqual`.
- **Logging:** never log the token.

- [ ] **Step 3:** Run: `mvn -B -q -Dtest=WalletDownloadTokensTest test`. Expected: PASS.

### Task 17: Pass builder (test first)

**Files:**
- Create: `service/wallet/AppleWalletPassBuilder.java`
- Test: `service/wallet/AppleWalletPassBuilderTest.java`

- [ ] **Step 1: Failing test.** In the test, generate an RSA key pair and a self-signed certificate (BouncyCastle `JcaX509v3CertificateBuilder`) to act as both the pass certificate and the WWDR certificate. Wrap them into an in-memory PKCS#12 and base64 it into the properties. Build a pass from a `WalletPass` with a known code, then unzip the result and assert:
- the entries are exactly `pass.json`, `manifest.json`, `signature`, `icon.png` and `icon@2x.png`;
- every hash in `manifest.json` equals the SHA-1 of its entry;
- `pass.json` has `passTypeIdentifier`, `teamIdentifier`, `serialNumber` = `"TICKET-<id>"`, and `barcodes[0].message` = the code with `format` = `PKBarcodeFormatQR`;
- the `signature` parses as `CMSSignedData`, and verifies over the `manifest.json` bytes with `JcaSimpleSignerInfoVerifierBuilder` against the test certificate.

- [ ] **Step 2: Implement it**
- **`pass.json`**, built with Jackson `ObjectMapper`:
  - `formatVersion: 1`, `description`, `organizationName`, `logoText` = organization name;
  - `serialNumber`, `passTypeIdentifier`, `teamIdentifier`;
  - `foregroundColor` / `labelColor` = `rgb(255, 255, 255)`, `backgroundColor` = the accent as `rgb(r, g, b)`;
  - `relevantDate` = `startsAt` in ISO format;
  - `barcodes`: `[ { format: PKBarcodeFormatQR, message: code, messageEncoding: iso-8859-1 } ]`;
  - `eventTicket.primaryFields`: the title;
  - `eventTicket.secondaryFields`: the date, as an ISO value with `dateStyle`/`timeStyle` `PKDateStyleMedium`/`PKDateStyleShort`, and the place;
  - `eventTicket.auxiliaryFields`: the holder and subtitle.
  - **Labels** come from `messages.properties` through `LocalizedMessages.get(locale, "wallet.apple.label.*")`, using `UserLocales` from the user's `preferredLocale`. Add `wallet.apple.label.event`, `.date`, `.place`, `.holder` and `.type` to `messages.properties`.
- **Icons:** `icon.png` (29×29) and `icon@2x.png` (58×58), drawn with `BufferedImage` and `Graphics2D` as a rounded square in the accent colour, and written with `ImageIO`. No binary assets are committed.
- **`manifest.json`:** `{ filename: sha1Hex(bytes) }` for every entry except `manifest.json` and `signature`.
- **`signature`:** a detached CMS signature made with BouncyCastle.

```java
CMSSignedDataGenerator generator = new CMSSignedDataGenerator();
ContentSigner signer = new JcaContentSignerBuilder("SHA256withRSA").build(privateKey);
generator.addSignerInfoGenerator(new JcaSignerInfoGeneratorBuilder(
    new JcaDigestCalculatorProviderBuilder().build()).build(signer, passCertificate));
generator.addCertificates(new JcaCertStore(List.of(passCertificate, wwdrCertificate)));
byte[] signature = generator.generate(new CMSProcessableByteArray(manifestBytes), false).getEncoded();
```

- **Loading credentials:** load the PKCS#12 once and cache it in a field after the first build. Load the WWDR certificate as DER or PEM through `CertificateFactory.getInstance("X.509")`.
- **Errors:** any `GeneralSecurityException`, `CMSException`, `OperatorCreationException` or `IOException` becomes `ServiceUnavailableException("Apple Wallet pass could not be created", "WALLET_EXPORT_UNAVAILABLE")`.
- **Archive:** zip the entries with `ZipOutputStream` using `ZipEntry` names exactly as listed.

- [ ] **Step 3:** Run: `mvn -B -q -Dtest=AppleWalletPassBuilderTest test`. Expected: PASS.

### Task 18: Endpoints, security, rate limit and contract

**Files:**
- Modify: `WalletController.java`, `SecurityConfig.java`, `RequestRateLimiter.java`, `WalletService.java` (`appleEnabled` comes from `properties.getWallet().getApple().isConfigured()`)
- Modify: the contract files

- [ ] **Step 1: Endpoints**

```java
@GetMapping("/passes/{kind}/{passId}/apple")
@PreAuthorize("isAuthenticated()")
public WalletLinkDto apple(@PathVariable String kind, @PathVariable UUID passId, Authentication authentication,
                           HttpServletRequest request) {
    return walletService.appleDownloadLink(authentication.getName(), kind, passId, request);
}

@GetMapping(value = "/apple-pass/{token}", produces = "application/vnd.apple.pkpass")
public ResponseEntity<byte[]> applePass(@PathVariable String token, HttpServletRequest request) {
    rateLimiter.checkWalletDownload(clientAddressResolver.resolve(request));
    byte[] body = walletService.applePass(token);
    return ResponseEntity.ok()
        .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"pass.pkpass\"")
        .header(HttpHeaders.CACHE_CONTROL, "no-store")
        .body(body);
}
```

How the service handles these:
- **`appleDownloadLink`:** returns 404 when Apple is not configured. It checks ownership with `requireOwned`, issues a token, and builds the absolute URL from the request's scheme and host plus the contract path. Behind the pilot's proxy, `server.forward-headers-strategy` must already be set; confirm this in `application.yml` before relying on the request host.
- **`applePass`:** returns 410 Gone with code `WALLET_LINK_EXPIRED` for an invalid or expired token. Otherwise it reloads the user by id, re-checks ownership with `requireOwned`, and builds the pass.

- [ ] **Step 2: Security.** In `SecurityConfig`, permit `GET apiPrefix + "/wallet/apple-pass/**"`, next to the existing public matchers. Add a short code comment only if the surrounding config already explains its exceptions; otherwise none, per the repository's no-comments rule.

- [ ] **Step 3: Rate limit.** Add `checkWalletDownload(ip)` as `bucket("wallet-download:ip", hash(ip), 30, 600)`.

- [ ] **Step 4: Contract.** Add `walletPassApple` = `/wallet/passes/:kind/:passId/apple` and `walletApplePassDownload` = `/wallet/apple-pass/:token`. Run `pnpm contracts:validate`. If the validator also checks that anonymous routes match `SecurityConfig`, update whatever list it reads.

- [ ] **Step 5: Tests.** Extend `WalletControllerWebMvcTest`:
- `/apple` returns 404 when not configured;
- the download route is reachable anonymously;
- an expired token returns 410;
- a successful download returns `application/vnd.apple.pkpass` with `Cache-Control: no-store`.

Extend `WalletServiceTest`: a token made for user A can't download user B's pass, because the user from the token must still own the pass.

### Task 19: Client buttons (web and mobile)

**Files:**
- Modify: `apps/web/src/components/wallet/AddToWalletButtons.tsx`, `apps/web/src/lib/api.ts` (`walletApi.appleLink`)
- Modify: `apps/mobile/app/pass/[kind]/[id].tsx`, `apps/mobile/lib/api.ts` (`getAppleWalletLink`)
- Create: the official badge SVGs, downloaded from Apple's "Add to Apple Wallet" guidelines page (developer.apple.com/wallet/add-to-apple-wallet-guidelines). Save them in `apps/web/public/wallet-badges/` as `apple-<lang>.svg` for the languages Apple provides among en, af, fr, pt, sw, zu, nd and sn, falling back to `en`. For mobile, inline the SVG markup in `apps/mobile/lib/walletBadges.ts` and render it with `SvgXml` from `react-native-svg`, which is already installed.

- [ ] **Step 1: Web.** When `pass.appleWallet` is true, render the badge as a button. On click it calls `walletApi.appleLink(kind, id)` and sets `window.location.href = url`. Safari on iPhone and Mac then hands the `.pkpass` to Wallet. On error, show `wallet:add.failed`.
- [ ] **Step 2: Mobile.** Show the badge only when `Platform.OS === 'ios' && pass.appleWallet`. Fetch the link and call `Linking.openURL(url)`, which opens Safari and then the Wallet sheet.
- [ ] **Step 3: Tests.** Web: the button appears only with `appleWallet: true`, and a click navigates to the returned URL; stub `window.location`. Mobile: test any pure helper added. Rendering on a device is checked by hand in Task 25.

### Task 20: Phase 4 check

- [ ] Run the backend tests, then the full web and mobile checks from Tasks 10 and 14.
- [ ] Run: `pnpm audit --prod --audit-level high`. BouncyCastle is a Maven dependency, so this mainly confirms nothing else changed. Trivy runs in CI.

---

## Phase 5: Google Wallet export

### Task 21: Settings and validation

- [ ] Add `Google` settings to `RaceTrackerProperties.Wallet`: `issuerId` and `serviceAccountKey` (the JSON text), with `isConfigured()` and `isPartlyConfigured()`. Parse the key JSON once to read `client_email` and `private_key`, and treat a missing field as not configured. Add the production validator case and its test.

### Task 22: Link builder (test first)

**Files:**
- Create: `service/wallet/GoogleWalletLinkBuilder.java`
- Test: `service/wallet/GoogleWalletLinkBuilderTest.java`

- [ ] **Step 1: Failing test.** Generate an RSA key pair in the test and build a fake service-account JSON with `client_email` and a PKCS#8 PEM `private_key`. Build a link for a ticket pass, take the JWT after `https://pay.google.com/gp/v/save/`, and verify it with `Jwts.parser().verifyWith(publicKey)`. Assert:
- `iss` = the `client_email`, `aud` = `google`, `typ` = `savetowallet`;
- `payload.eventTicketObjects[0].id` = `"<issuerId>.TICKET-<id>"`;
- `barcode.value` = the code, `barcode.type` = `QR_CODE`;
- the class id is `"<issuerId>.event-<eventId>"`.

For a gate pass or race entry, assert `payload.genericObjects[0]` instead.

- [ ] **Step 2: Implement it.**
- **Key:** parse the PEM, strip the header and footer, base64-decode, and load it with `KeyFactory.getInstance("RSA")` and `PKCS8EncodedKeySpec`.
- **Signing:** `Jwts.builder().issuer(email).audience().add("google").and().claim("typ", "savetowallet").claim("origins", List.of(frontendBaseUrl)).claim("payload", payload).signWith(privateKey, Jwts.SIG.RS256).compact()`.
- **Payload, tickets:** `eventTicketClasses` with `id`, `issuerName`, `eventName.defaultValue`, `dateTime.start`, `venue.name.defaultValue` and `reviewStatus: UNDER_REVIEW`; and `eventTicketObjects` with `id`, `classId`, `state: ACTIVE`, `ticketHolderName`, `barcode` and `hexBackgroundColor` = the accent.
- **Payload, gate passes and race entries:** `genericClasses` and `genericObjects`, with `cardTitle`, `header`, `subheader`, `barcode` and `hexBackgroundColor`.
- **Origins:** use `properties.getEmail().getFrontendBaseUrl()`, the same base URL `TicketOrderService.returnUrl` uses.
- **Errors:** signing failures become `ServiceUnavailableException(..., "WALLET_EXPORT_UNAVAILABLE")`.

- [ ] **Step 3:** Run: `mvn -B -q -Dtest=GoogleWalletLinkBuilderTest test`. Expected: PASS.

### Task 23: Endpoint, contract and clients

- [ ] Add `GET /wallet/passes/{kind}/{passId}/google`, which returns `WalletLinkDto`, or 404 when Google is not configured. Wire `googleEnabled` from `isConfigured()`. Add the contract entry `walletPassGoogle`, then run `pnpm contracts:validate`.
- [ ] **Web:** an official "Add to Google Wallet" badge, downloaded from Google's brand guidelines (developers.google.com/wallet/generic/resources/brand-guidelines) into `apps/web/public/wallet-badges/google-<lang>.svg`. Clicking it opens the link in a new tab.
- [ ] **Mobile:** show the badge only when `Platform.OS === 'android' && pass.googleWallet`, and open it with `Linking.openURL(url)`.
- [ ] **Tests:** the controller returns 404 when not configured and 200 with a URL starting `https://pay.google.com/gp/v/save/` when configured. Web: the button appears only with `googleWallet: true`.

### Task 24: Phase 5 check

- [ ] Run the full verification set (Task 25, Step 1).

---

## Phase 6: Verification and docs

### Task 25: Full verification, runbook and README

- [ ] **Step 1: Full verification**

```bash
pnpm contracts:validate
pnpm i18n:check
pnpm --filter web lint && pnpm --filter web typecheck && pnpm --filter web test && pnpm --filter web build
pnpm --dir apps/mobile lint && pnpm --dir apps/mobile exec tsc --noEmit && pnpm --dir apps/mobile test
pnpm --filter rfid-gateway test
cd apps/backend && mvn -B test
```

Expected: everything passes.

- [ ] **Step 2: Runbook.** Add a "Phone wallets" section to `docs/pilot-operations-runbook.md`:
- **Apple:** create a Pass Type ID and its certificate in the Apple Developer portal. Export it as `.p12` and base64 it into `APPLE_WALLET_CERTIFICATE`, setting `APPLE_WALLET_CERTIFICATE_PASSWORD`. Download Apple's WWDR G4 intermediate certificate and base64 it into `APPLE_WALLET_WWDR_CERTIFICATE`. Set `APPLE_WALLET_PASS_TYPE_ID` and `APPLE_WALLET_TEAM_ID`.
- **Google:** register as a Google Wallet issuer in the Business Console, create a Google Cloud service account, grant it access in the console, and put its JSON key in `GOOGLE_WALLET_SERVICE_ACCOUNT_KEY`. Set `GOOGLE_WALLET_ISSUER_ID`.
- **Notes:** passes saved to phone wallets are static copies; after a reissue the person must add the pass again. A partly configured export stops a production server from starting.

- [ ] **Step 3: READMEs.** List the new environment variables in `apps/backend/README.md`, and add the wallet to `.env.pilot.example` with empty values. Update `apps/mobile/README.md` (done in Task 14).

- [ ] **Step 4: Manual checks.** With real credentials on a staging backend:
- an iPhone adds a ticket, a gate pass and a race entry to Apple Wallet;
- an Android phone adds them to Google Wallet;
- the gate scanner admits each one once and then shows "Already admitted".

Record the results in the PR.

---

## Self-review notes

- **Design coverage:** contents, the gate-pass email rule, race-entry rule, the four endpoints plus the download route, Apple and Google builders, static-copy behaviour, error codes (`WALLET_EXPORT_UNAVAILABLE`, `WALLET_LINK_EXPIRED`), the web `/wallet` with redirect, the mobile wallet with offline cache, accessibility (reduced motion, labelled buttons, contrast check), the 8 locales and the runbook are each covered by a task.
- **Types:** `WalletPassKind` names match across the backend enum, `WalletPassDto.kind`, the web and mobile `WalletPassKind`, and the `kind` path parameter (`TICKET`, `GATE_PASS`, `RACE_ENTRY`). `details[].key` values match the `wallet:details.*` translation keys.
- **Known gaps for the implementer to confirm while working:**
  - The exact `ParticipantRepository` method returns participants with `race` and `category` loaded. If lazy loading causes N+1 queries, add a fetch-join query.
  - The contract validator's handling of anonymous routes.
  - The forward-headers setting behind the proxy.
