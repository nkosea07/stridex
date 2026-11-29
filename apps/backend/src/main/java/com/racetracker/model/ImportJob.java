package com.racetracker.model;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "import_jobs")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ImportJob {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "race_id", nullable = false)
    private Race race;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by_id", nullable = false)
    private User createdBy;

    @Column(nullable = false)
    private String fileName;

    @Column(name = "source_path", columnDefinition = "TEXT")
    private String sourcePath;

    @Column(nullable = false)
    @Builder.Default
    private Integer attempts = 0;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Builder.Default
    private JobStatus status = JobStatus.PENDING;

    @Builder.Default
    private Integer totalRows = 0;
    @Builder.Default
    private Integer processedRows = 0;
    @Builder.Default
    private Integer successCount = 0;
    @Builder.Default
    private Integer errorCount = 0;

    @Column(columnDefinition = "TEXT")
    private String errorMessage;

    @Column(name = "row_errors", columnDefinition = "TEXT")
    private String rowErrors;

    @CreationTimestamp
    private OffsetDateTime createdAt;

    @UpdateTimestamp
    private OffsetDateTime updatedAt;

    private OffsetDateTime startedAt;
    private OffsetDateTime completedAt;

    public enum JobStatus {
        PENDING, PROCESSING, COMPLETED, FAILED
    }
}
