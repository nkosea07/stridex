package com.racetracker.model;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "ticket_scans")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class TicketScan {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "event_id", nullable = false)
    private TicketedEvent event;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "gate_id")
    private EventGate gate;

    @Enumerated(EnumType.STRING)
    @Column(name = "credential_kind", length = 10)
    private CredentialKind credentialKind;

    @Column(name = "credential_id")
    private UUID credentialId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private Result result;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "scanned_by")
    private User scannedBy;

    @Column(name = "device_id", length = 80)
    private String deviceId;

    @CreationTimestamp
    @Column(name = "scanned_at", nullable = false, updatable = false)
    private OffsetDateTime scannedAt;

    public enum CredentialKind {
        TICKET, PASS
    }

    public enum Result {
        ADMITTED, ALREADY_ADMITTED, INVALID_CODE, WRONG_EVENT, WRONG_ZONE, OUTDATED_CODE, REVOKED, VOID,
        NOT_YET_VALID, EXPIRED, GATE_CLOSED
    }
}
