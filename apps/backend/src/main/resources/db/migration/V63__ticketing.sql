-- Ticketing and gate passes for races and independent events: categories, events, zones and
-- gates, ticket types with atomic stock, orders with timed holds, issued tickets, gate passes,
-- event staff and an append-only scan log.
-- Re-runnable: every object is created only if missing and the category seed skips existing codes.

CREATE TABLE IF NOT EXISTS event_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(40) NOT NULL,
    name VARCHAR(80) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_event_categories_code UNIQUE (code)
);

INSERT INTO event_categories (code, name, sort_order) VALUES
    ('RUNNING', 'Running', 10),
    ('SPORT', 'Sport', 20),
    ('MUSIC', 'Music', 30),
    ('CONFERENCE', 'Conference', 40),
    ('EXPO', 'Expo', 50),
    ('COMMUNITY', 'Community', 60),
    ('CORPORATE', 'Corporate', 70),
    ('OTHER', 'Other', 80)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS ticketed_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id UUID NOT NULL REFERENCES event_categories(id) ON DELETE RESTRICT,
    race_id UUID REFERENCES races(id) ON DELETE RESTRICT,
    name VARCHAR(200) NOT NULL,
    description TEXT,
    venue_name VARCHAR(200),
    venue_address VARCHAR(300),
    city VARCHAR(120),
    country VARCHAR(120),
    timezone VARCHAR(64) NOT NULL,
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    visibility VARCHAR(20) NOT NULL DEFAULT 'PUBLIC',
    currency VARCHAR(3) NOT NULL,
    sales_close_minutes_before_start INTEGER NOT NULL DEFAULT 0,
    complimentary_pass_quota INTEGER,
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT ck_ticketed_events_status CHECK (status IN ('DRAFT', 'ON_SALE', 'SALES_CLOSED', 'COMPLETED', 'CANCELLED')),
    CONSTRAINT ck_ticketed_events_visibility CHECK (visibility IN ('PUBLIC', 'UNLISTED')),
    CONSTRAINT ck_ticketed_events_window CHECK (ends_at > starts_at),
    CONSTRAINT ck_ticketed_events_sales_close CHECK (sales_close_minutes_before_start >= 0),
    CONSTRAINT ck_ticketed_events_comp_quota CHECK (complimentary_pass_quota IS NULL OR complimentary_pass_quota >= 0)
);

CREATE INDEX IF NOT EXISTS idx_ticketed_events_public ON ticketed_events (status, visibility, starts_at);
CREATE INDEX IF NOT EXISTS idx_ticketed_events_category ON ticketed_events (category_id);
CREATE INDEX IF NOT EXISTS idx_ticketed_events_race ON ticketed_events (race_id) WHERE race_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ticketed_events_created_by ON ticketed_events (created_by);

CREATE TABLE IF NOT EXISTS event_zones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES ticketed_events(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_event_zones_name UNIQUE (event_id, name)
);

CREATE TABLE IF NOT EXISTS event_gates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES ticketed_events(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_event_gates_name UNIQUE (event_id, name)
);

CREATE TABLE IF NOT EXISTS event_gate_zones (
    gate_id UUID NOT NULL REFERENCES event_gates(id) ON DELETE CASCADE,
    zone_id UUID NOT NULL REFERENCES event_zones(id) ON DELETE CASCADE,
    PRIMARY KEY (gate_id, zone_id)
);

CREATE TABLE IF NOT EXISTS ticket_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES ticketed_events(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    description TEXT,
    price NUMERIC(12, 2) NOT NULL,
    capacity INTEGER,
    sold_count INTEGER NOT NULL DEFAULT 0,
    held_count INTEGER NOT NULL DEFAULT 0,
    sales_start TIMESTAMPTZ,
    sales_end TIMESTAMPTZ,
    min_per_order INTEGER NOT NULL DEFAULT 1,
    max_per_order INTEGER NOT NULL DEFAULT 10,
    max_per_account INTEGER,
    transfer_policy VARCHAR(20) NOT NULL DEFAULT 'FACE_VALUE',
    hidden BOOLEAN NOT NULL DEFAULT FALSE,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_ticket_types_name UNIQUE (event_id, name),
    CONSTRAINT ck_ticket_types_price CHECK (price >= 0),
    CONSTRAINT ck_ticket_types_capacity CHECK (capacity IS NULL OR capacity > 0),
    CONSTRAINT ck_ticket_types_counts CHECK (sold_count >= 0 AND held_count >= 0),
    CONSTRAINT ck_ticket_types_stock CHECK (capacity IS NULL OR sold_count + held_count <= capacity),
    CONSTRAINT ck_ticket_types_order_limits CHECK (min_per_order >= 1 AND max_per_order >= min_per_order),
    CONSTRAINT ck_ticket_types_account_limit CHECK (max_per_account IS NULL OR max_per_account >= 1),
    CONSTRAINT ck_ticket_types_sales_window CHECK (sales_start IS NULL OR sales_end IS NULL OR sales_end > sales_start),
    CONSTRAINT ck_ticket_types_transfer CHECK (transfer_policy IN ('NONE', 'FACE_VALUE'))
);

CREATE INDEX IF NOT EXISTS idx_ticket_types_event ON ticket_types (event_id, sort_order);

CREATE TABLE IF NOT EXISTS ticket_type_zones (
    ticket_type_id UUID NOT NULL REFERENCES ticket_types(id) ON DELETE CASCADE,
    zone_id UUID NOT NULL REFERENCES event_zones(id) ON DELETE CASCADE,
    PRIMARY KEY (ticket_type_id, zone_id)
);

CREATE TABLE IF NOT EXISTS ticket_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES ticketed_events(id) ON DELETE RESTRICT,
    buyer_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    status VARCHAR(20) NOT NULL,
    currency VARCHAR(3) NOT NULL,
    total_amount NUMERIC(12, 2) NOT NULL,
    idempotency_key VARCHAR(80) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    provider VARCHAR(30),
    provider_ref VARCHAR(120),
    merchant_reference VARCHAR(120),
    checkout_url TEXT,
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT ck_ticket_orders_status CHECK (status IN ('PENDING_PAYMENT', 'PAID', 'EXPIRED', 'FAILED', 'PAID_UNFULFILLED')),
    CONSTRAINT ck_ticket_orders_total CHECK (total_amount >= 0),
    CONSTRAINT uq_ticket_orders_idempotency UNIQUE (buyer_id, idempotency_key),
    CONSTRAINT uq_ticket_orders_merchant_reference UNIQUE (merchant_reference)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_ticket_orders_provider_ref ON ticket_orders (provider, provider_ref) WHERE provider_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ticket_orders_pending_expiry ON ticket_orders (expires_at) WHERE status = 'PENDING_PAYMENT';
CREATE INDEX IF NOT EXISTS idx_ticket_orders_buyer ON ticket_orders (buyer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ticket_orders_event ON ticket_orders (event_id, status);

CREATE TABLE IF NOT EXISTS ticket_order_lines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES ticket_orders(id) ON DELETE CASCADE,
    ticket_type_id UUID NOT NULL REFERENCES ticket_types(id) ON DELETE RESTRICT,
    quantity INTEGER NOT NULL,
    unit_price NUMERIC(12, 2) NOT NULL,
    attendee_names JSONB NOT NULL DEFAULT '[]'::jsonb,
    CONSTRAINT ck_ticket_order_lines_quantity CHECK (quantity > 0),
    CONSTRAINT ck_ticket_order_lines_price CHECK (unit_price >= 0),
    CONSTRAINT uq_ticket_order_lines_type UNIQUE (order_id, ticket_type_id)
);

CREATE INDEX IF NOT EXISTS idx_ticket_order_lines_type ON ticket_order_lines (ticket_type_id);

CREATE TABLE IF NOT EXISTS event_gate_passes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES ticketed_events(id) ON DELETE CASCADE,
    kind VARCHAR(20) NOT NULL,
    holder_name VARCHAR(200) NOT NULL,
    organisation VARCHAR(200),
    holder_email VARCHAR(255),
    vehicle_registration VARCHAR(30),
    valid_from TIMESTAMPTZ NOT NULL,
    valid_until TIMESTAMPTZ NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    credential_version INTEGER NOT NULL DEFAULT 1,
    issued_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    revoked_by UUID REFERENCES users(id) ON DELETE RESTRICT,
    revoked_at TIMESTAMPTZ,
    revocation_reason VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT ck_event_gate_passes_kind CHECK (kind IN ('STAFF', 'VENDOR', 'MEDIA', 'CONTRACTOR', 'VEHICLE', 'GUEST')),
    CONSTRAINT ck_event_gate_passes_status CHECK (status IN ('ACTIVE', 'REVOKED')),
    CONSTRAINT ck_event_gate_passes_window CHECK (valid_until > valid_from),
    CONSTRAINT ck_event_gate_passes_version CHECK (credential_version >= 1)
);

CREATE INDEX IF NOT EXISTS idx_event_gate_passes_event ON event_gate_passes (event_id, kind, status);

CREATE TABLE IF NOT EXISTS event_gate_pass_zones (
    pass_id UUID NOT NULL REFERENCES event_gate_passes(id) ON DELETE CASCADE,
    zone_id UUID NOT NULL REFERENCES event_zones(id) ON DELETE CASCADE,
    PRIMARY KEY (pass_id, zone_id)
);

CREATE TABLE IF NOT EXISTS tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES ticket_orders(id) ON DELETE RESTRICT,
    event_id UUID NOT NULL REFERENCES ticketed_events(id) ON DELETE RESTRICT,
    ticket_type_id UUID NOT NULL REFERENCES ticket_types(id) ON DELETE RESTRICT,
    holder_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    holder_name VARCHAR(200) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'VALID',
    credential_version INTEGER NOT NULL DEFAULT 1,
    price_paid NUMERIC(12, 2) NOT NULL,
    checked_in_at TIMESTAMPTZ,
    checked_in_gate_id UUID REFERENCES event_gates(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT ck_tickets_status CHECK (status IN ('VALID', 'CHECKED_IN', 'VOID')),
    CONSTRAINT ck_tickets_version CHECK (credential_version >= 1),
    CONSTRAINT ck_tickets_price CHECK (price_paid >= 0)
);

CREATE INDEX IF NOT EXISTS idx_tickets_holder ON tickets (holder_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tickets_event_status ON tickets (event_id, status);
CREATE INDEX IF NOT EXISTS idx_tickets_order ON tickets (order_id);

CREATE TABLE IF NOT EXISTS event_staff (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES ticketed_events(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL,
    assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT ck_event_staff_role CHECK (role IN ('MANAGER', 'SCANNER')),
    CONSTRAINT uq_event_staff_user UNIQUE (event_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_event_staff_user ON event_staff (user_id);

CREATE TABLE IF NOT EXISTS ticket_scans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES ticketed_events(id) ON DELETE CASCADE,
    gate_id UUID REFERENCES event_gates(id) ON DELETE SET NULL,
    credential_kind VARCHAR(10),
    credential_id UUID,
    result VARCHAR(30) NOT NULL,
    scanned_by UUID REFERENCES users(id) ON DELETE SET NULL,
    device_id VARCHAR(80),
    scanned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT ck_ticket_scans_kind CHECK (credential_kind IS NULL OR credential_kind IN ('TICKET', 'PASS')),
    CONSTRAINT ck_ticket_scans_result CHECK (result IN ('ADMITTED', 'ALREADY_ADMITTED', 'INVALID_CODE', 'WRONG_EVENT',
        'WRONG_ZONE', 'OUTDATED_CODE', 'REVOKED', 'VOID', 'NOT_YET_VALID', 'EXPIRED', 'GATE_CLOSED'))
);

CREATE INDEX IF NOT EXISTS idx_ticket_scans_event_time ON ticket_scans (event_id, scanned_at DESC);
CREATE INDEX IF NOT EXISTS idx_ticket_scans_credential ON ticket_scans (credential_id, scanned_at DESC) WHERE credential_id IS NOT NULL;
