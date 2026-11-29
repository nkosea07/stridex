package com.racetracker.repository;

import com.racetracker.model.CheckpointRecord;
import com.racetracker.model.RfidReadEvent.RfidReadEventStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.EnumSet;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@EnabledIfEnvironmentVariable(named = "FLYWAY_TEST_URL", matches = ".+")
class TimingEnumQueriesPostgresTest {
    @DynamicPropertySource
    static void postgres(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> System.getenv("FLYWAY_TEST_URL"));
        registry.add("spring.datasource.username", () -> System.getenv().getOrDefault("FLYWAY_TEST_USERNAME", ""));
        registry.add("spring.datasource.password", () -> System.getenv().getOrDefault("FLYWAY_TEST_PASSWORD", ""));
    }

    private static final OffsetDateTime NOW = OffsetDateTime.now(ZoneOffset.UTC).truncatedTo(ChronoUnit.MILLIS);

    @Autowired JdbcTemplate jdbc;
    @Autowired RfidReadEventRepository events;
    @Autowired CheckpointRecordRepository records;

    private UUID raceId;
    private UUID checkpointId;

    @BeforeEach
    void race() {
        raceId = UUID.randomUUID();
        checkpointId = UUID.randomUUID();
        jdbc.update("INSERT INTO races (id, name, race_type, race_date, start_time, timezone, status) "
            + "VALUES (?, 'Enum Query Test', 'MARATHON', DATE '2026-11-22', TIME '08:00', 'UTC', 'IN_PROGRESS')", raceId);
        jdbc.update("INSERT INTO checkpoints (id, race_id, name, checkpoint_type, order_index) "
            + "VALUES (?, ?, 'Start', 'START', 0)", checkpointId, raceId);
    }

    @Test
    void recoveryReturnsOnlySettledReceivedReadsThatAreDue() {
        UUID due = read("TAG-DUE", RfidReadEventStatus.RECEIVED, NOW.minusMinutes(2), null);
        UUID unsettled = read("TAG-NEW", RfidReadEventStatus.RECEIVED, NOW, null);
        UUID backingOff = read("TAG-RETRY", RfidReadEventStatus.RECEIVED, NOW.minusMinutes(2), NOW.plusMinutes(5));
        UUID accepted = read("TAG-DONE", RfidReadEventStatus.ACCEPTED, NOW.minusMinutes(2), null);

        List<UUID> ids = events.findRecoverableIdsByStatus(RfidReadEventStatus.RECEIVED, NOW.minusSeconds(30), NOW,
            PageRequest.of(0, 500));

        assertThat(ids).contains(due).doesNotContain(unsettled, backingOff, accepted);
    }

    @Test
    void tagSummaryCountsOnlyReadsWithTheRequestedStatus() {
        read("TAG-A", RfidReadEventStatus.UNKNOWN_TAG, NOW.minusMinutes(3), null);
        read("TAG-A", RfidReadEventStatus.UNKNOWN_TAG, NOW.minusMinutes(2), null);
        read("TAG-B", RfidReadEventStatus.UNKNOWN_TAG, NOW.minusMinutes(1), null);
        read("TAG-C", RfidReadEventStatus.ACCEPTED, NOW.minusMinutes(1), null);

        List<Object[]> rows = events.findTagSummaryByRaceIdAndStatus(raceId, RfidReadEventStatus.UNKNOWN_TAG,
            PageRequest.of(0, 10));

        assertThat(rows).extracting(row -> row[0], row -> ((Number) row[1]).longValue())
            .containsExactly(tuple("TAG-A", 2L), tuple("TAG-B", 1L));
    }

    @Test
    void requeueMovesOnlyTheSelectedStatusesBackToReceived() {
        UUID unknown = read("TAG-A", RfidReadEventStatus.UNKNOWN_TAG, NOW.minusMinutes(3), null);
        UUID ignored = read("TAG-B", RfidReadEventStatus.IGNORED, NOW.minusMinutes(2), null);
        UUID accepted = read("TAG-C", RfidReadEventStatus.ACCEPTED, NOW.minusMinutes(1), null);

        int requeued = events.requeueByRaceIdAndStatusIn(raceId,
            EnumSet.of(RfidReadEventStatus.UNKNOWN_TAG, RfidReadEventStatus.IGNORED), RfidReadEventStatus.RECEIVED);

        assertThat(requeued).isEqualTo(2);
        assertThat(status(unknown)).isEqualTo("RECEIVED");
        assertThat(status(ignored)).isEqualTo("RECEIVED");
        assertThat(status(accepted)).isEqualTo("ACCEPTED");
    }

    @Test
    void gateQueriesReturnOnlyUnadjustedRecordsOfTheRequestedMethodBeforeTheGun() {
        OffsetDateTime gun = NOW.minusMinutes(10);
        UUID waveId = UUID.randomUUID();
        jdbc.update("INSERT INTO race_waves (id, race_id, name, started_at) VALUES (?, ?, 'Wave 2', ?)", waveId, raceId, gun);

        UUID earlyRfid = record(participant(null), "RFID", gun.minusMinutes(1), null);
        record(participant(null), "MANUAL", gun.minusMinutes(1), null);
        record(participant(null), "RFID", gun.plusMinutes(1), null);
        record(participant(null), "RFID", gun.minusMinutes(1), gun.plusMinutes(2));
        UUID earlyInWave = record(participant(waveId), "RFID", gun.minusMinutes(1), null);

        assertThat(records.findUnadjustedBeforeGateWithoutWave(raceId, CheckpointRecord.RecordMethod.RFID, gun))
            .extracting(CheckpointRecord::getId).containsExactly(earlyRfid);
        assertThat(records.findUnadjustedBeforeGateInWave(raceId, waveId, CheckpointRecord.RecordMethod.RFID, gun))
            .extracting(CheckpointRecord::getId).containsExactly(earlyInWave);
    }

    private UUID read(String tag, RfidReadEventStatus status, OffsetDateTime receivedAt, OffsetDateTime nextAttemptAt) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO rfid_read_events (id, race_id, checkpoint_id, rfid_tag, read_at, received_at, status, "
                + "next_attempt_at) VALUES (?, ?, ?, ?, ?, ?, CAST(? AS rfid_read_event_status), ?)",
            id, raceId, checkpointId, tag, receivedAt.minusSeconds(1), receivedAt, status.name(), nextAttemptAt);
        return id;
    }

    private String status(UUID eventId) {
        return jdbc.queryForObject("SELECT status::text FROM rfid_read_events WHERE id = ?", String.class, eventId);
    }

    private UUID participant(UUID waveId) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO participants (id, race_id, wave_id, first_name, last_name, email, athlete_code, status) "
                + "VALUES (?, ?, ?, 'Enum', 'Runner', ?, ?, CAST('STARTED' AS participant_status))",
            id, raceId, waveId, "runner-" + id + "@example.test", "ATH-" + id.toString().substring(0, 12));
        return id;
    }

    private UUID record(UUID participantId, String method, OffsetDateTime recordedAt, OffsetDateTime adjustedRecordedAt) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO checkpoint_records (id, race_id, participant_id, checkpoint_id, recorded_at, record_method, "
                + "adjusted_recorded_at) VALUES (?, ?, ?, ?, ?, CAST(? AS record_method), ?)",
            id, raceId, participantId, checkpointId, recordedAt, method, adjustedRecordedAt);
        return id;
    }
}
