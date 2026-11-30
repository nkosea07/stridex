package com.racetracker.service.ticketing;

import com.racetracker.dto.ticketing.EventCategoryDto;
import com.racetracker.dto.ticketing.EventGateDto;
import com.racetracker.dto.ticketing.EventZoneDto;
import com.racetracker.dto.ticketing.GatePassDto;
import com.racetracker.dto.ticketing.MyTicketDto;
import com.racetracker.dto.ticketing.PublicTicketTypeDto;
import com.racetracker.dto.ticketing.TicketTypeDto;
import com.racetracker.dto.ticketing.TicketedEventDto;
import com.racetracker.model.EventCategory;
import com.racetracker.model.EventGate;
import com.racetracker.model.EventGatePass;
import com.racetracker.model.EventZone;
import com.racetracker.model.Ticket;
import com.racetracker.model.TicketType;
import com.racetracker.model.TicketedEvent;

import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;

final class TicketingDtos {

    private TicketingDtos() {
    }

    static EventCategoryDto category(EventCategory category) {
        return new EventCategoryDto(category.getId(), category.getCode(), category.getName(),
            Boolean.TRUE.equals(category.getActive()), category.getSortOrder() == null ? 0 : category.getSortOrder());
    }

    static TicketedEventDto event(TicketedEvent event, boolean canManage) {
        return new TicketedEventDto(event.getId(), category(event.getCategory()),
            event.getRace() == null ? null : event.getRace().getId(),
            event.getRace() == null ? null : event.getRace().getName(),
            event.getName(), event.getDescription(), event.getVenueName(), event.getVenueAddress(), event.getCity(),
            event.getCountry(), event.getTimezone(), event.getStartsAt(), event.getEndsAt(), event.getStatus().name(),
            event.getVisibility().name(), event.getCurrency(), event.getSalesCloseMinutesBeforeStart(),
            event.getComplimentaryPassQuota(), canManage, event.getCreatedAt());
    }

    static List<EventZoneDto> zones(Collection<EventZone> zones) {
        return zones.stream()
            .sorted(Comparator.comparing(EventZone::getName, String.CASE_INSENSITIVE_ORDER))
            .map(zone -> new EventZoneDto(zone.getId(), zone.getName()))
            .toList();
    }

    static List<String> zoneNames(Collection<EventZone> zones) {
        return zones.stream().map(EventZone::getName).sorted(String.CASE_INSENSITIVE_ORDER).toList();
    }

    static EventGateDto gate(EventGate gate) {
        return new EventGateDto(gate.getId(), gate.getName(), Boolean.TRUE.equals(gate.getActive()), zones(gate.getZones()));
    }

    static Integer remaining(TicketType type) {
        if (type.getCapacity() == null) {
            return null;
        }
        return Math.max(0, type.getCapacity() - type.getSoldCount() - type.getHeldCount());
    }

    static TicketTypeDto ticketType(TicketType type, String currency) {
        return new TicketTypeDto(type.getId(), type.getName(), type.getDescription(), type.getPrice(), currency,
            type.getCapacity(), type.getSoldCount(), type.getHeldCount(), remaining(type), type.getSalesStart(),
            type.getSalesEnd(), type.getMinPerOrder(), type.getMaxPerOrder(), type.getMaxPerAccount(),
            type.getTransferPolicy().name(), Boolean.TRUE.equals(type.getHidden()), Boolean.TRUE.equals(type.getActive()),
            type.getSortOrder(), zones(type.getZones()));
    }

    static boolean typeOnSale(TicketType type, OffsetDateTime now) {
        return Boolean.TRUE.equals(type.getActive())
            && (type.getSalesStart() == null || !now.isBefore(type.getSalesStart()))
            && (type.getSalesEnd() == null || now.isBefore(type.getSalesEnd()));
    }

    static PublicTicketTypeDto publicTicketType(TicketType type, String currency, boolean eventSalesOpen, OffsetDateTime now) {
        Integer remaining = remaining(type);
        boolean soldOut = remaining != null && remaining == 0;
        return new PublicTicketTypeDto(type.getId(), type.getName(), type.getDescription(), type.getPrice(), currency,
            remaining, soldOut, eventSalesOpen && !soldOut && typeOnSale(type, now), type.getSalesStart(),
            type.getSalesEnd(), type.getMinPerOrder(), type.getMaxPerOrder(), zoneNames(type.getZones()));
    }

    static GatePassDto pass(EventGatePass pass) {
        return new GatePassDto(pass.getId(), pass.getKind().name(), pass.getHolderName(), pass.getOrganisation(),
            pass.getHolderEmail(), pass.getVehicleRegistration(), pass.getValidFrom(), pass.getValidUntil(),
            pass.getStatus().name(), zones(pass.getZones()), pass.getCreatedAt(), pass.getRevokedAt(),
            pass.getRevocationReason());
    }

    static MyTicketDto ticket(Ticket ticket, String code) {
        TicketedEvent event = ticket.getEvent();
        return new MyTicketDto(ticket.getId(), event.getId(), event.getName(), event.getStartsAt(), event.getEndsAt(),
            event.getVenueName(), event.getCity(), event.getTimezone(), ticket.getTicketType().getName(),
            zoneNames(ticket.getTicketType().getZones()), ticket.getHolderName(), ticket.getStatus().name(),
            ticket.getPricePaid(), event.getCurrency(), ticket.getCheckedInAt(), code);
    }
}
