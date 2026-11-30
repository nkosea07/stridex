package com.racetracker.model;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.OffsetDateTime;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

@Entity
@Table(name = "event_gate_passes")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class EventGatePass {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "event_id", nullable = false)
    private TicketedEvent event;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Kind kind;

    @Column(name = "holder_name", nullable = false, length = 200)
    private String holderName;

    @Column(length = 200)
    private String organisation;

    @Column(name = "holder_email", length = 255)
    private String holderEmail;

    @Column(name = "vehicle_registration", length = 30)
    private String vehicleRegistration;

    @Column(name = "valid_from", nullable = false)
    private OffsetDateTime validFrom;

    @Column(name = "valid_until", nullable = false)
    private OffsetDateTime validUntil;

    @Enumerated(EnumType.STRING)
    @Builder.Default
    @Column(nullable = false, length = 20)
    private Status status = Status.ACTIVE;

    @Builder.Default
    @Column(name = "credential_version", nullable = false)
    private Integer credentialVersion = 1;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "issued_by", nullable = false)
    private User issuedBy;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "revoked_by")
    private User revokedBy;

    @Column(name = "revoked_at")
    private OffsetDateTime revokedAt;

    @Column(name = "revocation_reason", length = 500)
    private String revocationReason;

    @Builder.Default
    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(name = "event_gate_pass_zones",
        joinColumns = @JoinColumn(name = "pass_id"),
        inverseJoinColumns = @JoinColumn(name = "zone_id"))
    private Set<EventZone> zones = new HashSet<>();

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    public enum Kind {
        STAFF, VENDOR, MEDIA, CONTRACTOR, VEHICLE, GUEST
    }

    public enum Status {
        ACTIVE, REVOKED
    }
}
