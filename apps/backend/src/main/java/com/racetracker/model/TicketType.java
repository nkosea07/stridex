package com.racetracker.model;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

@Entity
@Table(name = "ticket_types")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class TicketType {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "event_id", nullable = false)
    private TicketedEvent event;

    @Column(nullable = false, length = 120)
    private String name;

    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal price;

    private Integer capacity;

    @Builder.Default
    @Column(name = "sold_count", nullable = false)
    private Integer soldCount = 0;

    @Builder.Default
    @Column(name = "held_count", nullable = false)
    private Integer heldCount = 0;

    @Column(name = "sales_start")
    private OffsetDateTime salesStart;

    @Column(name = "sales_end")
    private OffsetDateTime salesEnd;

    @Builder.Default
    @Column(name = "min_per_order", nullable = false)
    private Integer minPerOrder = 1;

    @Builder.Default
    @Column(name = "max_per_order", nullable = false)
    private Integer maxPerOrder = 10;

    @Column(name = "max_per_account")
    private Integer maxPerAccount;

    @Enumerated(EnumType.STRING)
    @Builder.Default
    @Column(name = "transfer_policy", nullable = false, length = 20)
    private TransferPolicy transferPolicy = TransferPolicy.FACE_VALUE;

    @Builder.Default
    @Column(nullable = false)
    private Boolean hidden = false;

    @Builder.Default
    @Column(nullable = false)
    private Boolean active = true;

    @Builder.Default
    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder = 0;

    @Builder.Default
    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(name = "ticket_type_zones",
        joinColumns = @JoinColumn(name = "ticket_type_id"),
        inverseJoinColumns = @JoinColumn(name = "zone_id"))
    private Set<EventZone> zones = new HashSet<>();

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    @org.hibernate.annotations.UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    public enum TransferPolicy {
        NONE, FACE_VALUE
    }
}
