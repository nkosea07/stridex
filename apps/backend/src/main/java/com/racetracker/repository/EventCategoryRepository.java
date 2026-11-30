package com.racetracker.repository;

import com.racetracker.model.EventCategory;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface EventCategoryRepository extends JpaRepository<EventCategory, UUID> {

    List<EventCategory> findAllByOrderBySortOrderAscNameAsc();

    List<EventCategory> findAllByActiveTrueOrderBySortOrderAscNameAsc();

    boolean existsByCodeIgnoreCase(String code);
}
