package com.racetracker.service.ticketing;

import com.racetracker.config.RaceTrackerProperties;
import com.racetracker.dto.ticketing.EventCategoryDto;
import com.racetracker.dto.ticketing.EventCategoryRequest;
import com.racetracker.dto.ticketing.EventGateDto;
import com.racetracker.dto.ticketing.EventGateRequest;
import com.racetracker.dto.ticketing.EventSalesSummaryDto;
import com.racetracker.dto.ticketing.EventStaffDto;
import com.racetracker.dto.ticketing.EventStaffRequest;
import com.racetracker.dto.ticketing.EventZoneDto;
import com.racetracker.dto.ticketing.EventZoneRequest;
import com.racetracker.dto.ticketing.PublicEventDto;
import com.racetracker.dto.ticketing.PublicEventSummaryDto;
import com.racetracker.dto.ticketing.TicketTypeDto;
import com.racetracker.dto.ticketing.TicketTypeRequest;
import com.racetracker.dto.ticketing.TicketedEventDto;
import com.racetracker.dto.ticketing.TicketedEventRequest;
import com.racetracker.exception.ApiException;
import com.racetracker.exception.ConflictException;
import com.racetracker.exception.ResourceNotFoundException;
import com.racetracker.model.EventCategory;
import com.racetracker.model.EventGate;
import com.racetracker.model.EventStaff;
import com.racetracker.model.EventZone;
import com.racetracker.model.Race;
import com.racetracker.model.Ticket;
import com.racetracker.model.TicketOrder;
import com.racetracker.model.TicketType;
import com.racetracker.model.TicketedEvent;
import com.racetracker.model.User;
import com.racetracker.repository.EventCategoryRepository;
import com.racetracker.repository.EventGatePassRepository;
import com.racetracker.repository.EventGateRepository;
import com.racetracker.repository.EventStaffRepository;
import com.racetracker.repository.EventZoneRepository;
import com.racetracker.repository.RaceRepository;
import com.racetracker.repository.TicketOrderRepository;
import com.racetracker.repository.TicketRepository;
import com.racetracker.repository.TicketTypeRepository;
import com.racetracker.repository.TicketedEventRepository;
import com.racetracker.repository.UserRepository;
import com.racetracker.security.TicketingAccessGuard;
import com.racetracker.service.AuditEventService;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.DateTimeException;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.Collection;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class TicketingEventService {

    private static final Set<TicketedEvent.Status> PUBLIC_LIST_STATUSES =
        EnumSet.of(TicketedEvent.Status.ON_SALE, TicketedEvent.Status.SALES_CLOSED);
    private static final Set<TicketedEvent.Status> PUBLIC_DETAIL_STATUSES = EnumSet.of(TicketedEvent.Status.ON_SALE,
        TicketedEvent.Status.SALES_CLOSED, TicketedEvent.Status.COMPLETED, TicketedEvent.Status.CANCELLED);
    private static final Set<TicketedEvent.Status> CLOSED_STATUSES =
        EnumSet.of(TicketedEvent.Status.COMPLETED, TicketedEvent.Status.CANCELLED);
    private static final Set<TicketOrder.Status> ORDERS_BLOCKING_CANCELLATION =
        EnumSet.of(TicketOrder.Status.PENDING_PAYMENT, TicketOrder.Status.PAID, TicketOrder.Status.PAID_UNFULFILLED);
    private static final Set<User.UserRole> STAFF_ROLES =
        EnumSet.of(User.UserRole.RACE_ADMIN, User.UserRole.OFFICIAL, User.UserRole.VOLUNTEER);

    private final TicketedEventRepository eventRepository;
    private final EventCategoryRepository categoryRepository;
    private final EventZoneRepository zoneRepository;
    private final EventGateRepository gateRepository;
    private final TicketTypeRepository ticketTypeRepository;
    private final EventStaffRepository staffRepository;
    private final EventGatePassRepository passRepository;
    private final TicketOrderRepository orderRepository;
    private final TicketRepository ticketRepository;
    private final RaceRepository raceRepository;
    private final UserRepository userRepository;
    private final TicketingAccessGuard accessGuard;
    private final AuditEventService auditEventService;
    private final RaceTrackerProperties properties;

    public TicketingEventService(TicketedEventRepository eventRepository, EventCategoryRepository categoryRepository,
                                 EventZoneRepository zoneRepository, EventGateRepository gateRepository,
                                 TicketTypeRepository ticketTypeRepository, EventStaffRepository staffRepository,
                                 EventGatePassRepository passRepository, TicketOrderRepository orderRepository,
                                 TicketRepository ticketRepository, RaceRepository raceRepository,
                                 UserRepository userRepository, TicketingAccessGuard accessGuard,
                                 AuditEventService auditEventService, RaceTrackerProperties properties) {
        this.eventRepository = eventRepository;
        this.categoryRepository = categoryRepository;
        this.zoneRepository = zoneRepository;
        this.gateRepository = gateRepository;
        this.ticketTypeRepository = ticketTypeRepository;
        this.staffRepository = staffRepository;
        this.passRepository = passRepository;
        this.orderRepository = orderRepository;
        this.ticketRepository = ticketRepository;
        this.raceRepository = raceRepository;
        this.userRepository = userRepository;
        this.accessGuard = accessGuard;
        this.auditEventService = auditEventService;
        this.properties = properties;
    }

    @Transactional(readOnly = true)
    public List<EventCategoryDto> categories(boolean includeInactive) {
        List<EventCategory> categories = includeInactive
            ? categoryRepository.findAllByOrderBySortOrderAscNameAsc()
            : categoryRepository.findAllByActiveTrueOrderBySortOrderAscNameAsc();
        return categories.stream().map(TicketingDtos::category).toList();
    }

    @Transactional
    public EventCategoryDto createCategory(EventCategoryRequest request, String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        if (categoryRepository.existsByCodeIgnoreCase(request.code())) {
            throw new ConflictException("A category with this code already exists", "EVENT_CATEGORY_EXISTS");
        }
        EventCategory category = categoryRepository.save(EventCategory.builder()
            .code(request.code())
            .name(request.name().trim())
            .active(request.active() == null || request.active())
            .sortOrder(request.sortOrder() == null ? 0 : request.sortOrder())
            .build());
        auditEventService.recordInCurrentTransaction("EVENT_CATEGORY_CREATED", actor.getId(), "EVENT_CATEGORY",
            category.getId().toString(), "SUCCESS", Map.of("code", category.getCode()));
        return TicketingDtos.category(category);
    }

    @Transactional
    public EventCategoryDto updateCategory(UUID categoryId, EventCategoryRequest request, String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        EventCategory category = categoryRepository.findById(categoryId)
            .orElseThrow(() -> new ResourceNotFoundException("Category not found"));
        if (!category.getCode().equalsIgnoreCase(request.code())) {
            throw new ApiException("A category code cannot be changed", "EVENT_CATEGORY_CODE_IMMUTABLE");
        }
        category.setName(request.name().trim());
        if (request.active() != null) {
            category.setActive(request.active());
        }
        if (request.sortOrder() != null) {
            category.setSortOrder(request.sortOrder());
        }
        auditEventService.recordInCurrentTransaction("EVENT_CATEGORY_UPDATED", actor.getId(), "EVENT_CATEGORY",
            category.getId().toString(), "SUCCESS", Map.of("active", category.getActive()));
        return TicketingDtos.category(category);
    }

    @Transactional
    public TicketedEventDto createEvent(TicketedEventRequest request, String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        Race race = request.raceId() == null ? null : raceRepository.findById(request.raceId())
            .orElseThrow(() -> new ResourceNotFoundException("Race not found"));
        accessGuard.assertCanCreate(actor, race);

        TicketedEvent event = TicketedEvent.builder()
            .race(race)
            .createdBy(actor)
            .build();
        applyEventFields(event, request, race);
        event = eventRepository.save(event);
        auditEventService.recordInCurrentTransaction("TICKETED_EVENT_CREATED", actor.getId(), "TICKETED_EVENT",
            event.getId().toString(), "SUCCESS", Map.of("raceLinked", race != null));
        return TicketingDtos.event(event, true);
    }

    @Transactional
    public TicketedEventDto updateEvent(UUID eventId, TicketedEventRequest request, String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        TicketedEvent event = requireEvent(eventId);
        accessGuard.assertCanManage(event, actor);
        if (CLOSED_STATUSES.contains(event.getStatus())) {
            throw new ConflictException("Completed or cancelled events cannot be edited", "TICKETED_EVENT_CLOSED");
        }
        UUID currentRaceId = event.getRace() == null ? null : event.getRace().getId();
        if (!java.util.Objects.equals(currentRaceId, request.raceId())) {
            throw new ApiException("The linked race cannot be changed", "TICKETED_EVENT_RACE_IMMUTABLE");
        }
        if (!event.getCurrency().equals(resolveCurrency(request, event.getRace()))
            && orderRepository.existsByEventIdAndStatusIn(eventId, EnumSet.allOf(TicketOrder.Status.class))) {
            throw new ConflictException("The currency cannot change once orders exist", "TICKETED_EVENT_CURRENCY_LOCKED");
        }
        applyEventFields(event, request, event.getRace());
        auditEventService.recordInCurrentTransaction("TICKETED_EVENT_UPDATED", actor.getId(), "TICKETED_EVENT",
            event.getId().toString(), "SUCCESS", Map.of());
        return TicketingDtos.event(event, true);
    }

    @Transactional(readOnly = true)
    public TicketedEventDto getManaged(UUID eventId, String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        TicketedEvent event = requireEvent(eventId);
        accessGuard.assertCanScan(event, actor);
        return TicketingDtos.event(event, accessGuard.canManage(event, actor));
    }

    @Transactional(readOnly = true)
    public Page<TicketedEventDto> listManaged(String actorEmail, Pageable pageable) {
        User actor = accessGuard.requireActor(actorEmail);
        Page<TicketedEvent> events = actor.getRole() == User.UserRole.SUPER_ADMIN
            ? eventRepository.findAllForAdmin(pageable)
            : eventRepository.findManagedBy(actor.getId(), pageable);
        return events.map(event -> TicketingDtos.event(event, accessGuard.canManage(event, actor)));
    }

    @Transactional
    public TicketedEventDto changeStatus(UUID eventId, String status, String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        TicketedEvent event = eventRepository.findByIdForUpdate(eventId)
            .orElseThrow(() -> new ResourceNotFoundException("Event not found"));
        accessGuard.assertCanManage(event, actor);
        TicketedEvent.Status target = TicketedEvent.Status.valueOf(status);
        TicketedEvent.Status current = event.getStatus();
        if (current == target) {
            return TicketingDtos.event(event, true);
        }
        boolean allowed = switch (target) {
            case ON_SALE -> current == TicketedEvent.Status.DRAFT || current == TicketedEvent.Status.SALES_CLOSED;
            case SALES_CLOSED -> current == TicketedEvent.Status.ON_SALE;
            case COMPLETED -> current == TicketedEvent.Status.ON_SALE || current == TicketedEvent.Status.SALES_CLOSED;
            case CANCELLED -> !CLOSED_STATUSES.contains(current);
            case DRAFT -> false;
        };
        if (!allowed) {
            throw new ConflictException("An event cannot move from " + current + " to " + target,
                "TICKETED_EVENT_STATUS_TRANSITION");
        }
        if (target == TicketedEvent.Status.ON_SALE && !ticketTypeRepository.existsByEventIdAndActiveTrue(eventId)) {
            throw new ConflictException("Add at least one active ticket type before opening sales",
                "TICKETED_EVENT_NO_TICKET_TYPES");
        }
        if (target == TicketedEvent.Status.CANCELLED
            && orderRepository.existsByEventIdAndStatusIn(eventId, ORDERS_BLOCKING_CANCELLATION)) {
            throw new ConflictException("Refund every order before cancelling this event", "TICKETED_EVENT_HAS_ORDERS");
        }
        event.setStatus(target);
        auditEventService.recordInCurrentTransaction("TICKETED_EVENT_STATUS_CHANGED", actor.getId(), "TICKETED_EVENT",
            event.getId().toString(), "SUCCESS", Map.of("from", current.name(), "to", target.name()));
        return TicketingDtos.event(event, true);
    }

    @Transactional(readOnly = true)
    public List<EventZoneDto> zones(UUID eventId, String actorEmail) {
        TicketedEvent event = requireEvent(eventId);
        accessGuard.assertCanScan(event, accessGuard.requireActor(actorEmail));
        return TicketingDtos.zones(zoneRepository.findByEventIdOrderByNameAsc(eventId));
    }

    @Transactional
    public EventZoneDto addZone(UUID eventId, EventZoneRequest request, String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        TicketedEvent event = requireOpenManagedEvent(eventId, actor);
        String name = request.name().trim();
        if (zoneRepository.existsByEventIdAndNameIgnoreCase(eventId, name)) {
            throw new ConflictException("This event already has a zone with that name", "EVENT_ZONE_EXISTS");
        }
        EventZone zone = zoneRepository.save(EventZone.builder().event(event).name(name).build());
        auditEventService.recordInCurrentTransaction("EVENT_ZONE_CREATED", actor.getId(), "TICKETED_EVENT",
            eventId.toString(), "SUCCESS", Map.of("zoneId", zone.getId().toString()));
        return new EventZoneDto(zone.getId(), zone.getName());
    }

    @Transactional
    public void deleteZone(UUID eventId, UUID zoneId, String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        requireOpenManagedEvent(eventId, actor);
        EventZone zone = zoneRepository.findByIdAndEventId(zoneId, eventId)
            .orElseThrow(() -> new ResourceNotFoundException("Zone not found"));
        if (ticketTypeRepository.isZoneUsed(zoneId) || gateRepository.isZoneUsed(zoneId) || passRepository.isZoneUsed(zoneId)) {
            throw new ConflictException("Remove this zone from ticket types, gates and passes first", "EVENT_ZONE_IN_USE");
        }
        zoneRepository.delete(zone);
        auditEventService.recordInCurrentTransaction("EVENT_ZONE_DELETED", actor.getId(), "TICKETED_EVENT",
            eventId.toString(), "SUCCESS", Map.of("zoneId", zoneId.toString()));
    }

    @Transactional(readOnly = true)
    public List<EventGateDto> gates(UUID eventId, String actorEmail) {
        TicketedEvent event = requireEvent(eventId);
        accessGuard.assertCanScan(event, accessGuard.requireActor(actorEmail));
        return gateRepository.findByEventIdOrderByNameAsc(eventId).stream().map(TicketingDtos::gate).toList();
    }

    @Transactional
    public EventGateDto addGate(UUID eventId, EventGateRequest request, String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        TicketedEvent event = requireOpenManagedEvent(eventId, actor);
        String name = request.name().trim();
        if (gateRepository.existsByEventIdAndNameIgnoreCase(eventId, name)) {
            throw new ConflictException("This event already has a gate with that name", "EVENT_GATE_EXISTS");
        }
        EventGate gate = EventGate.builder()
            .event(event)
            .name(name)
            .active(request.active() == null || request.active())
            .zones(resolveZones(eventId, request.zoneIds()))
            .build();
        gate = gateRepository.save(gate);
        auditEventService.recordInCurrentTransaction("EVENT_GATE_CREATED", actor.getId(), "TICKETED_EVENT",
            eventId.toString(), "SUCCESS", Map.of("gateId", gate.getId().toString()));
        return TicketingDtos.gate(gate);
    }

    @Transactional
    public EventGateDto updateGate(UUID eventId, UUID gateId, EventGateRequest request, String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        requireOpenManagedEvent(eventId, actor);
        EventGate gate = gateRepository.findByIdAndEventId(gateId, eventId)
            .orElseThrow(() -> new ResourceNotFoundException("Gate not found"));
        String name = request.name().trim();
        if (!gate.getName().equalsIgnoreCase(name) && gateRepository.existsByEventIdAndNameIgnoreCase(eventId, name)) {
            throw new ConflictException("This event already has a gate with that name", "EVENT_GATE_EXISTS");
        }
        gate.setName(name);
        if (request.active() != null) {
            gate.setActive(request.active());
        }
        gate.setZones(resolveZones(eventId, request.zoneIds()));
        auditEventService.recordInCurrentTransaction("EVENT_GATE_UPDATED", actor.getId(), "TICKETED_EVENT",
            eventId.toString(), "SUCCESS", Map.of("gateId", gateId.toString(), "active", gate.getActive()));
        return TicketingDtos.gate(gate);
    }

    @Transactional(readOnly = true)
    public List<TicketTypeDto> ticketTypes(UUID eventId, String actorEmail) {
        TicketedEvent event = requireEvent(eventId);
        accessGuard.assertCanManage(event, accessGuard.requireActor(actorEmail));
        return ticketTypeRepository.findByEventIdOrderBySortOrderAscNameAsc(eventId).stream()
            .map(type -> TicketingDtos.ticketType(type, event.getCurrency()))
            .toList();
    }

    @Transactional
    public TicketTypeDto createTicketType(UUID eventId, TicketTypeRequest request, String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        TicketedEvent event = requireOpenManagedEvent(eventId, actor);
        String name = request.name().trim();
        if (ticketTypeRepository.existsByEventIdAndNameIgnoreCase(eventId, name)) {
            throw new ConflictException("This event already has a ticket type with that name", "TICKET_TYPE_EXISTS");
        }
        TicketType type = TicketType.builder().event(event).build();
        applyTicketTypeFields(type, request, eventId);
        type = ticketTypeRepository.save(type);
        auditEventService.recordInCurrentTransaction("TICKET_TYPE_CREATED", actor.getId(), "TICKETED_EVENT",
            eventId.toString(), "SUCCESS", Map.of("ticketTypeId", type.getId().toString(), "price", type.getPrice().toPlainString()));
        return TicketingDtos.ticketType(type, event.getCurrency());
    }

    @Transactional
    public TicketTypeDto updateTicketType(UUID eventId, UUID ticketTypeId, TicketTypeRequest request, String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        TicketedEvent event = requireOpenManagedEvent(eventId, actor);
        TicketType type = ticketTypeRepository.findByIdAndEventId(ticketTypeId, eventId)
            .orElseThrow(() -> new ResourceNotFoundException("Ticket type not found"));
        String name = request.name().trim();
        if (!type.getName().equalsIgnoreCase(name) && ticketTypeRepository.existsByEventIdAndNameIgnoreCase(eventId, name)) {
            throw new ConflictException("This event already has a ticket type with that name", "TICKET_TYPE_EXISTS");
        }
        if (request.capacity() != null && request.capacity() < type.getSoldCount() + type.getHeldCount()) {
            throw new ConflictException("Capacity cannot be lower than tickets already sold or held",
                "TICKET_TYPE_CAPACITY_BELOW_SOLD");
        }
        BigDecimal previousPrice = type.getPrice();
        applyTicketTypeFields(type, request, eventId);
        auditEventService.recordInCurrentTransaction("TICKET_TYPE_UPDATED", actor.getId(), "TICKETED_EVENT",
            eventId.toString(), "SUCCESS", Map.of("ticketTypeId", ticketTypeId.toString(),
                "previousPrice", previousPrice.toPlainString(), "price", type.getPrice().toPlainString()));
        return TicketingDtos.ticketType(type, event.getCurrency());
    }

    @Transactional(readOnly = true)
    public List<EventStaffDto> staff(UUID eventId, String actorEmail) {
        TicketedEvent event = requireEvent(eventId);
        accessGuard.assertCanManage(event, accessGuard.requireActor(actorEmail));
        return staffRepository.findByEventIdOrderByAssignedAtAsc(eventId).stream()
            .map(member -> new EventStaffDto(member.getUser().getId(), member.getUser().getFirstName(),
                member.getUser().getLastName(), member.getUser().getEmail(), member.getRole().name(), member.getAssignedAt()))
            .toList();
    }

    @Transactional
    public EventStaffDto assignStaff(UUID eventId, EventStaffRequest request, String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        TicketedEvent event = requireEvent(eventId);
        accessGuard.assertCanManage(event, actor);
        EventStaff.Role role = EventStaff.Role.valueOf(request.role());
        if (role == EventStaff.Role.MANAGER && !accessGuard.isOwnerOrSuperAdmin(event, actor)) {
            throw new AccessDeniedException("Only the event owner or a super admin can add managers");
        }
        User target = userRepository.findByEmailIgnoreCase(request.email().trim())
            .filter(user -> Boolean.TRUE.equals(user.getIsActive()) && Boolean.TRUE.equals(user.getEmailVerified()))
            .filter(user -> STAFF_ROLES.contains(user.getRole()))
            .orElseThrow(() -> new ResourceNotFoundException("No verified race admin, official or volunteer uses that email"));
        if (staffRepository.existsByEventIdAndUserId(eventId, target.getId())) {
            throw new ConflictException("This person is already on the event staff", "EVENT_STAFF_EXISTS");
        }
        EventStaff member = staffRepository.save(EventStaff.builder()
            .event(event).user(target).role(role).assignedBy(actor).build());
        auditEventService.recordInCurrentTransaction("EVENT_STAFF_ASSIGNED", actor.getId(), "TICKETED_EVENT",
            eventId.toString(), "SUCCESS", Map.of("userId", target.getId().toString(), "role", role.name()));
        return new EventStaffDto(target.getId(), target.getFirstName(), target.getLastName(), target.getEmail(),
            role.name(), member.getAssignedAt());
    }

    @Transactional
    public void removeStaff(UUID eventId, UUID userId, String actorEmail) {
        User actor = accessGuard.requireActor(actorEmail);
        TicketedEvent event = requireEvent(eventId);
        accessGuard.assertCanManage(event, actor);
        EventStaff member = staffRepository.findByEventIdAndUserId(eventId, userId)
            .orElseThrow(() -> new ResourceNotFoundException("This person is not on the event staff"));
        if (member.getRole() == EventStaff.Role.MANAGER && !accessGuard.isOwnerOrSuperAdmin(event, actor)) {
            throw new AccessDeniedException("Only the event owner or a super admin can remove managers");
        }
        staffRepository.delete(member);
        auditEventService.recordInCurrentTransaction("EVENT_STAFF_REMOVED", actor.getId(), "TICKETED_EVENT",
            eventId.toString(), "SUCCESS", Map.of("userId", userId.toString(), "role", member.getRole().name()));
    }

    @Transactional(readOnly = true)
    public Page<PublicEventSummaryDto> publicEvents(String categoryCode, Pageable pageable) {
        UUID categoryId = null;
        if (categoryCode != null && !categoryCode.isBlank()) {
            categoryId = categoryRepository.findAllByActiveTrueOrderBySortOrderAscNameAsc().stream()
                .filter(category -> category.getCode().equalsIgnoreCase(categoryCode.trim()))
                .map(EventCategory::getId)
                .findFirst()
                .orElse(null);
            if (categoryId == null) {
                return Page.empty(pageable);
            }
        }
        OffsetDateTime now = OffsetDateTime.now();
        Page<TicketedEvent> events = eventRepository.searchPublic(PUBLIC_LIST_STATUSES, now, categoryId, pageable);
        Map<UUID, BigDecimal> fromPrices = new HashMap<>();
        List<UUID> ids = events.getContent().stream().map(TicketedEvent::getId).toList();
        if (!ids.isEmpty()) {
            for (Object[] row : ticketTypeRepository.minPublicPrices(ids)) {
                fromPrices.put((UUID) row[0], (BigDecimal) row[1]);
            }
        }
        return events.map(event -> new PublicEventSummaryDto(event.getId(), event.getName(),
            TicketingDtos.category(event.getCategory()), event.getRace() == null ? null : event.getRace().getId(),
            event.getVenueName(), event.getCity(), event.getCountry(), event.getTimezone(), event.getStartsAt(),
            event.getEndsAt(), event.getStatus().name(), event.getCurrency(), fromPrices.get(event.getId()), salesOpen(event, now)));
    }

    @Transactional(readOnly = true)
    public PublicEventDto publicEvent(UUID eventId) {
        TicketedEvent event = eventRepository.findById(eventId)
            .filter(found -> PUBLIC_DETAIL_STATUSES.contains(found.getStatus()))
            .orElseThrow(() -> new ResourceNotFoundException("Event not found"));
        OffsetDateTime now = OffsetDateTime.now();
        boolean salesOpen = salesOpen(event, now);
        return new PublicEventDto(event.getId(), event.getName(), event.getDescription(),
            TicketingDtos.category(event.getCategory()), event.getRace() == null ? null : event.getRace().getId(),
            event.getVenueName(), event.getVenueAddress(), event.getCity(), event.getCountry(), event.getTimezone(),
            event.getStartsAt(), event.getEndsAt(), event.getStatus().name(), event.getCurrency(), salesOpen,
            ticketTypeRepository.findByEventIdOrderBySortOrderAscNameAsc(eventId).stream()
                .filter(type -> Boolean.TRUE.equals(type.getActive()) && !Boolean.TRUE.equals(type.getHidden()))
                .map(type -> TicketingDtos.publicTicketType(type, event.getCurrency(), salesOpen, now))
                .toList());
    }

    @Transactional(readOnly = true)
    public EventSalesSummaryDto summary(UUID eventId, String actorEmail) {
        TicketedEvent event = requireEvent(eventId);
        accessGuard.assertCanManage(event, accessGuard.requireActor(actorEmail));
        List<TicketType> types = ticketTypeRepository.findByEventIdOrderBySortOrderAscNameAsc(eventId);
        Map<String, Long> passes = new LinkedHashMap<>();
        for (Object[] row : passRepository.countActiveByKind(eventId)) {
            passes.put(row[0].toString(), (Long) row[1]);
        }
        return new EventSalesSummaryDto(event.getCurrency(),
            types.stream().mapToInt(TicketType::getSoldCount).sum(),
            types.stream().mapToInt(TicketType::getHeldCount).sum(),
            (int) ticketRepository.countByEventIdAndStatus(eventId, Ticket.Status.CHECKED_IN),
            orderRepository.paidRevenue(eventId),
            types.stream().map(type -> TicketingDtos.ticketType(type, event.getCurrency())).toList(),
            passes);
    }

    static boolean salesOpen(TicketedEvent event, OffsetDateTime now) {
        return event.getStatus() == TicketedEvent.Status.ON_SALE
            && now.isBefore(event.getStartsAt().minusMinutes(event.getSalesCloseMinutesBeforeStart()));
    }

    TicketedEvent requireEvent(UUID eventId) {
        return eventRepository.findById(eventId).orElseThrow(() -> new ResourceNotFoundException("Event not found"));
    }

    private TicketedEvent requireOpenManagedEvent(UUID eventId, User actor) {
        TicketedEvent event = requireEvent(eventId);
        accessGuard.assertCanManage(event, actor);
        if (CLOSED_STATUSES.contains(event.getStatus())) {
            throw new ConflictException("Completed or cancelled events cannot be changed", "TICKETED_EVENT_CLOSED");
        }
        return event;
    }

    private Set<EventZone> resolveZones(UUID eventId, Collection<UUID> zoneIds) {
        if (zoneIds == null || zoneIds.isEmpty()) {
            return new HashSet<>();
        }
        Set<UUID> requested = new HashSet<>(zoneIds);
        List<EventZone> zones = zoneRepository.findByEventIdAndIdIn(eventId, requested);
        if (zones.size() != requested.size()) {
            throw new ApiException("Every zone must belong to this event", "EVENT_ZONE_UNKNOWN");
        }
        return new HashSet<>(zones);
    }

    private void applyEventFields(TicketedEvent event, TicketedEventRequest request, Race race) {
        if (!request.endsAt().isAfter(request.startsAt())) {
            throw new ApiException("The event must end after it starts", "TICKETED_EVENT_WINDOW");
        }
        EventCategory category = categoryRepository.findById(request.categoryId())
            .filter(found -> Boolean.TRUE.equals(found.getActive())
                || (event.getCategory() != null && found.getId().equals(event.getCategory().getId())))
            .orElseThrow(() -> new ApiException("Choose an active category", "EVENT_CATEGORY_UNKNOWN"));
        event.setCategory(category);
        event.setName(request.name().trim());
        event.setDescription(blankToNull(request.description()));
        event.setVenueName(blankToNull(request.venueName()));
        event.setVenueAddress(blankToNull(request.venueAddress()));
        event.setCity(blankToNull(request.city()));
        event.setCountry(blankToNull(request.country()));
        event.setTimezone(resolveTimezone(request.timezone(), race));
        event.setStartsAt(request.startsAt());
        event.setEndsAt(request.endsAt());
        event.setVisibility(request.visibility() == null
            ? TicketedEvent.Visibility.PUBLIC : TicketedEvent.Visibility.valueOf(request.visibility()));
        event.setCurrency(resolveCurrency(request, race));
        event.setSalesCloseMinutesBeforeStart(request.salesCloseMinutesBeforeStart() == null
            ? 0 : request.salesCloseMinutesBeforeStart());
        event.setComplimentaryPassQuota(request.complimentaryPassQuota());
    }

    private String resolveCurrency(TicketedEventRequest request, Race race) {
        if (request.currency() != null && !request.currency().isBlank()) {
            return request.currency();
        }
        if (race != null && race.getCurrency() != null && !race.getCurrency().isBlank()) {
            return race.getCurrency().toUpperCase(Locale.ROOT);
        }
        return properties.getPayments().getCurrency();
    }

    private String resolveTimezone(String timezone, Race race) {
        String candidate = timezone != null && !timezone.isBlank() ? timezone.trim()
            : race != null && race.getTimezone() != null ? race.getTimezone() : "UTC";
        try {
            return ZoneId.of(candidate).getId();
        } catch (DateTimeException e) {
            throw new ApiException("Unknown timezone", "TICKETED_EVENT_TIMEZONE");
        }
    }

    private void applyTicketTypeFields(TicketType type, TicketTypeRequest request, UUID eventId) {
        if (request.salesStart() != null && request.salesEnd() != null && !request.salesEnd().isAfter(request.salesStart())) {
            throw new ApiException("Sales must end after they start", "TICKET_TYPE_SALES_WINDOW");
        }
        int min = request.minPerOrder() == null ? 1 : request.minPerOrder();
        int max = request.maxPerOrder() == null ? 10 : request.maxPerOrder();
        if (max < min) {
            throw new ApiException("The most per order cannot be lower than the least per order", "TICKET_TYPE_ORDER_LIMITS");
        }
        if (request.maxPerAccount() != null && request.maxPerAccount() < min) {
            throw new ApiException("The per-account limit cannot be lower than the least per order", "TICKET_TYPE_ACCOUNT_LIMIT");
        }
        type.setName(request.name().trim());
        type.setDescription(blankToNull(request.description()));
        type.setPrice(request.price().setScale(2, java.math.RoundingMode.UNNECESSARY));
        type.setCapacity(request.capacity());
        type.setSalesStart(request.salesStart());
        type.setSalesEnd(request.salesEnd());
        type.setMinPerOrder(min);
        type.setMaxPerOrder(max);
        type.setMaxPerAccount(request.maxPerAccount());
        type.setTransferPolicy(request.transferPolicy() == null
            ? TicketType.TransferPolicy.FACE_VALUE : TicketType.TransferPolicy.valueOf(request.transferPolicy()));
        type.setHidden(Boolean.TRUE.equals(request.hidden()));
        type.setActive(request.active() == null || request.active());
        type.setSortOrder(request.sortOrder() == null ? 0 : request.sortOrder());
        type.setZones(resolveZones(eventId, request.zoneIds()));
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
