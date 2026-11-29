package com.racetracker.model;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcType;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.dialect.PostgreSQLEnumJdbcType;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

@Entity
@Table(name = "races")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Race {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false, length = 64)
    @Builder.Default
    private String timezone = "UTC";

    @Column(columnDefinition = "TEXT")
    private String description;

    @Enumerated(EnumType.STRING)
    @JdbcType(PostgreSQLEnumJdbcType.class)
    @Column(name = "race_type", nullable = false, columnDefinition = "race_type")
    private RaceType raceType;

    @Enumerated(EnumType.STRING)
    @JdbcType(PostgreSQLEnumJdbcType.class)
    @Column(columnDefinition = "race_status")
    @Builder.Default
    private RaceStatus status = RaceStatus.DRAFT;

    // Location
    private String city;
    private String country;

    @Column(name = "start_location_lat", precision = 10, scale = 8)
    private BigDecimal startLocationLat;

    @Column(name = "start_location_lng", precision = 11, scale = 8)
    private BigDecimal startLocationLng;

    @Column(name = "finish_location_lat", precision = 10, scale = 8)
    private BigDecimal finishLocationLat;

    @Column(name = "finish_location_lng", precision = 11, scale = 8)
    private BigDecimal finishLocationLng;

    // Timing
    @Column(name = "race_date", nullable = false)
    private LocalDate raceDate;

    @Column(name = "start_time")
    private LocalTime startTime;

    @Column(name = "registration_opens")
    private OffsetDateTime registrationOpens;

    @Column(name = "registration_closes")
    private OffsetDateTime registrationCloses;

    // Details
    @Column(name = "distance_km", precision = 6, scale = 2)
    private BigDecimal distanceKm;

    @Column(name = "max_participants")
    private Integer maxParticipants;

    @Column(name = "registration_fee", precision = 10, scale = 2)
    private BigDecimal registrationFee;

    @Column(length = 3)
    @Builder.Default
    private String currency = "USD";

    // Media
    @Column(name = "banner_image_url")
    private String bannerImageUrl;

    @Column(name = "logo_url")
    private String logoUrl;

    @Column(name = "poster_url", columnDefinition = "TEXT")
    private String posterUrl;

    // Settings
    @Column(name = "is_public_registration")
    @Builder.Default
    private Boolean isPublicRegistration = true;

    @Column(name = "require_medical_clearance")
    @Builder.Default
    private Boolean requireMedicalClearance = false;

    @Column(name = "require_approval")
    @Builder.Default
    private Boolean requireApproval = false;

    @Column(name = "waitlist_enabled")
    @Builder.Default
    private Boolean waitlistEnabled = false;

    @Column(name = "require_waiver")
    @Builder.Default
    private Boolean requireWaiver = false;

    @Column(name = "waiver_version")
    private String waiverVersion;

    @Column(name = "waiver_text", columnDefinition = "TEXT")
    private String waiverText;

    @Column(name = "results_published_at")
    private OffsetDateTime resultsPublishedAt;

    @Column(name = "started_at")
    private OffsetDateTime startedAt;

    @Column(name = "results_certified_at")
    private OffsetDateTime resultsCertifiedAt;

    @Column(name = "results_certified_by")
    private UUID resultsCertifiedBy;

    @Column(name = "completed_at")
    private OffsetDateTime completedAt;

    @Column(name = "archived_at")
    private OffsetDateTime archivedAt;

    @Column(name = "cancellation_reason", columnDefinition = "TEXT")
    private String cancellationReason;

    @Column(name = "cancelled_at")
    private OffsetDateTime cancelledAt;

    @Column(name = "early_bird_ends_at")
    private OffsetDateTime earlyBirdEndsAt;

    @Column(name = "early_bird_fee", precision = 10, scale = 2)
    private BigDecimal earlyBirdFee;

    @Column(name = "team_fee", precision = 10, scale = 2)
    private BigDecimal teamFee;

    @Column(name = "bib_prefix", length = 12)
    private String bibPrefix;

    @Column(name = "next_bib_sequence", nullable = false)
    @Builder.Default
    private Integer nextBibSequence = 1;

    @Column(name = "bib_width", nullable = false)
    @Builder.Default
    private Integer bibWidth = 4;

    @Column(name = "medal_places", nullable = false)
    @Builder.Default
    private Integer medalPlaces = 3;

    @Column(name = "bib_template", nullable = false, length = 40)
    @Builder.Default
    private String bibTemplate = "CLASSIC";

    @Column(name = "bib_accent_color", length = 12)
    private String bibAccentColor;

    // Ownership
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @CreationTimestamp
    @Column(name = "created_at")
    private OffsetDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private OffsetDateTime updatedAt;

    // Relationships
    @OneToMany(mappedBy = "race", cascade = CascadeType.ALL, orphanRemoval = true)
    @Builder.Default
    private Set<RaceCategory> categories = new HashSet<>();

    @OneToMany(mappedBy = "race", cascade = CascadeType.ALL, orphanRemoval = true)
    @Builder.Default
    private Set<Checkpoint> checkpoints = new HashSet<>();

    @OneToMany(mappedBy = "race", cascade = CascadeType.ALL, orphanRemoval = true)
    @Builder.Default
    private Set<Participant> participants = new HashSet<>();

    @org.hibernate.annotations.Formula("(select count(*) from participants p where p.race_id = id)")
    private Long participantTotal;

    @ManyToMany
    @JoinTable(
        name = "race_admins",
        joinColumns = @JoinColumn(name = "race_id"),
        inverseJoinColumns = @JoinColumn(name = "user_id")
    )
    @Builder.Default
    private Set<User> admins = new HashSet<>();

    public enum RaceType {
        MARATHON, HALF_MARATHON, ULTRA_MARATHON, TEN_K, FIVE_K, TRAIL, CYCLING, TRIATHLON, OTHER
    }

    public enum RaceStatus {
        DRAFT, REGISTRATION_OPEN, REGISTRATION_CLOSED, IN_PROGRESS, COMPLETED, CANCELLED
    }
}
