package com.racetracker.repository;

import com.racetracker.model.TicketScan;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface TicketScanRepository extends JpaRepository<TicketScan, UUID> {

    @Query("""
        select s from TicketScan s left join fetch s.gate left join fetch s.scannedBy
        where s.event.id = :eventId and (:gateId is null or s.gate.id = :gateId)
        order by s.scannedAt desc
    """)
    List<TicketScan> findRecent(@Param("eventId") UUID eventId, @Param("gateId") UUID gateId, Pageable pageable);
}
