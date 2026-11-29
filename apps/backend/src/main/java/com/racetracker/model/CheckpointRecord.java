package com.racetracker.model;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcType;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.dialect.PostgreSQLEnumJdbcType;
import org.hibernate.type.SqlTypes;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@org.hibernate.annotations.SQLRestriction("voided_at is null")
@Table(name = "checkpoint_records", 
       uniqueConstraints = @UniqueConstraint(columnNames = {"participant_id", "checkpoint_id"}))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CheckpointRecord {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "participant_id", nullable = false)
    private Participant participant;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "checkpoint_id", nullable = false)
    private Checkpoint checkpoint;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "race_id", nullable = false)
    private Race race;

    @Builder.Default
    @Column(name = "pass_number", nullable = false)
    private Integer passNumber = 1;

    @Column(name = "recorded_at", nullable = false)
    private OffsetDateTime recordedAt;

    @Enumerated(EnumType.STRING)
    @JdbcType(PostgreSQLEnumJdbcType.class)
    @Column(name = "record_method", nullable = false, columnDefinition = "record_method")
    private RecordMethod recordMethod;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "recorded_by")
    private User recordedBy;

    @Column(name = "split_time")
    @JdbcTypeCode(SqlTypes.INTERVAL_SECOND)
    private Duration splitTime;

    @Column(name = "elapsed_time")
    @JdbcTypeCode(SqlTypes.INTERVAL_SECOND)
    private Duration elapsedTime;

    @Column(name = "is_verified")
    @Builder.Default
    private Boolean isVerified = false;

    @Column(name = "is_cutoff_missed")
    @Builder.Default
    private Boolean isCutoffMissed = false;

    @Column(name = "adjusted_recorded_at")
    private OffsetDateTime adjustedRecordedAt;

    @Column(name = "adjustment_reason")
    private String adjustmentReason;

    @Column(name = "adjusted_by")
    private UUID adjustedBy;

    @Column(name = "adjusted_at")
    private OffsetDateTime adjustedAt;

    @Column(columnDefinition = "TEXT")
    private String notes;

    @Column(name = "voided_at")
    private OffsetDateTime voidedAt;

    @Column(name = "voided_by")
    private UUID voidedBy;

    @Column(name = "void_reason", length = 500)
    private String voidReason;

    @CreationTimestamp
    @Column(name = "created_at")
    private OffsetDateTime createdAt;

    public enum RecordMethod {
        RFID, QR_CODE, MANUAL, GPS_AUTO
    }
}
