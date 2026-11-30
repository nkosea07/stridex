package com.racetracker.service;

import com.racetracker.config.RaceTrackerProperties;
import com.racetracker.model.TicketScan;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class TicketCredentialsTest {

    private static final String JWT_SECRET = "a-test-jwt-secret-that-is-long-enough-for-hmac";

    private final UUID ticketId = UUID.randomUUID();
    private final UUID eventId = UUID.randomUUID();

    @Test
    void issuedCodeVerifiesAndCarriesItsFields() {
        TicketCredentials credentials = credentials(null);

        String code = credentials.issue(TicketScan.CredentialKind.TICKET, ticketId, eventId, 3);

        assertThat(code).startsWith("RT1.").doesNotContain("=");
        assertThat(credentials.verify(code)).contains(
            new TicketCredentials.Credential(TicketScan.CredentialKind.TICKET, ticketId, eventId, 3));
    }

    @Test
    void theSameSeedGivesTheSameKeyAcrossRestarts() {
        String seed = Base64.getEncoder().encodeToString(new byte[32]);
        String code = credentials(seed).issue(TicketScan.CredentialKind.PASS, ticketId, eventId, 1);

        assertThat(credentials(seed).verify(code)).isPresent();
        assertThat(credentials(null).verify(credentials(null).issue(TicketScan.CredentialKind.PASS, ticketId, eventId, 1)))
            .isPresent();
    }

    @Test
    void codesFromAnotherKeyOrWithEditedFieldsAreRejected() {
        String code = credentials(null).issue(TicketScan.CredentialKind.TICKET, ticketId, eventId, 1);
        byte[] otherSeed = new byte[32];
        otherSeed[0] = 1;
        TicketCredentials other = credentials(Base64.getEncoder().encodeToString(otherSeed));

        assertThat(other.verify(code)).isEmpty();

        String[] parts = code.split("\\.");
        String forgedPayload = Base64.getUrlEncoder().withoutPadding().encodeToString(
            ("TICKET|" + ticketId + "|" + eventId + "|2").getBytes(StandardCharsets.UTF_8));
        assertThat(credentials(null).verify(parts[0] + "." + forgedPayload + "." + parts[2])).isEmpty();
    }

    @Test
    void malformedCodesAreRejectedWithoutErrors() {
        TicketCredentials credentials = credentials(null);

        assertThat(credentials.verify(null)).isEmpty();
        assertThat(credentials.verify("")).isEmpty();
        assertThat(credentials.verify("AMS-PARTICIPANT-123")).isEmpty();
        assertThat(credentials.verify("RT1.@@@.###")).isEmpty();
        assertThat(credentials.verify("RT1." + "a".repeat(500))).isEmpty();
    }

    @Test
    void aConfiguredSeedMustBeThirtyTwoBytesOfBase64() {
        assertThatThrownBy(() -> credentials("not base64!"))
            .isInstanceOf(IllegalStateException.class).hasMessageContaining("base64");
        assertThatThrownBy(() -> credentials(Base64.getEncoder().encodeToString(new byte[16])))
            .isInstanceOf(IllegalStateException.class).hasMessageContaining("32 bytes");
        assertThatThrownBy(() -> new TicketCredentials(new RaceTrackerProperties(), ""))
            .isInstanceOf(IllegalStateException.class);
    }

    private static TicketCredentials credentials(String seed) {
        RaceTrackerProperties properties = new RaceTrackerProperties();
        properties.getTicketing().setSigningSeed(seed);
        return new TicketCredentials(properties, JWT_SECRET);
    }
}
