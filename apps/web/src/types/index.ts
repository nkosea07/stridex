export type UserRole = 'SUPER_ADMIN' | 'RACE_ADMIN' | 'OFFICIAL' | 'VOLUNTEER' | 'ATHLETE' | 'SPECTATOR'

export type StaffRole = 'OFFICIAL' | 'VOLUNTEER'

export interface RaceStaffMember {
  userId: string
  firstName: string
  lastName: string
  email: string
  role: UserRole
  assignedAt: string | null
}

export interface StaffCandidate {
  userId: string
  firstName: string
  lastName: string
  email: string
  role: UserRole
  assignedToRace: boolean
}
export type UserCapability = 'ATHLETE' | 'SPECTATOR'
export type RegistrationExperience = UserCapability

export interface User {
  id: string
  email: string
  firstName: string
  lastName: string
  role: UserRole
  capabilities: UserCapability[]
  preferredCapability: UserCapability | null
  phone?: string
  isActive: boolean
  emailVerified: boolean
  createdAt: string
  privacyPolicyVersion?: string | null
  termsVersion?: string | null
  legalAcceptanceRequired?: boolean | null
  preferredLocale?: string | null
}

export interface LegalAcceptance {
  privacyPolicyVersion: string
  privacyPolicyAcceptedAt: string
  termsVersion: string
  termsAcceptedAt: string
}

export type OrganizerApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

export interface OrganizerApplicationReview {
  id: string
  applicantEmail: string
  applicantFirstName: string
  applicantLastName: string
  emailVerified: boolean
  organizationName: string
  status: OrganizerApplicationStatus
  reviewNotes?: string | null
  createdAt: string
  reviewedAt?: string | null
  reviewedByEmail?: string | null
}

export interface OrganizerApplicationPage {
  items: OrganizerApplicationReview[]
  page: number
  size: number
  totalElements: number
  totalPages: number
}

export type RaceStatus = 'DRAFT' | 'REGISTRATION_OPEN' | 'REGISTRATION_CLOSED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'
export type RaceType = 'MARATHON' | 'HALF_MARATHON' | 'ULTRA_MARATHON' | '10K' | '5K' | 'TRAIL' | 'CYCLING' | 'TRIATHLON' | 'OTHER'

export interface Race {
  id: string
  name: string
  description?: string
  raceType: RaceType
  status: RaceStatus
  timezone?: string
  city?: string
  country?: string
  startLocationLat?: number
  startLocationLng?: number
  finishLocationLat?: number
  finishLocationLng?: number
  raceDate: string
  startTime?: string
  registrationOpens?: string
  registrationCloses?: string
  distanceKm?: number
  maxParticipants?: number
  registrationFee?: number
  currency: string
  bannerImageUrl?: string
  logoUrl?: string
  posterUrl?: string
  earlyBirdEndsAt?: string
  earlyBirdFee?: number
  teamFee?: number
  bibPrefix?: string
  bibWidth?: number
  medalPlaces?: number
  bibTemplate?: string
  bibAccentColor?: string
  cancellationReason?: string
  cancelledAt?: string
  isPublicRegistration: boolean
  requireMedicalClearance: boolean
  requireApproval: boolean
  waitlistEnabled: boolean
  requireWaiver: boolean
  waiverVersion?: string
  waiverText?: string
  participantCount?: number
  createdAt: string
  archivedAt?: string
}

export type PaymentStatus = 'UNPAID' | 'PENDING' | 'PAID' | 'WAIVED' | 'REFUNDED'
export type RegistrationDecision = 'APPROVE' | 'REJECT' | 'WAITLIST'

export interface Penalty {
  id: string
  participantId: string
  seconds: number
  reason?: string
  createdAt?: string
}

export interface AppNotification {
  id: string
  title: string
  message: string
  type?: string
  read: boolean
  timestamp?: string
}

export interface CheckInQr {
  participantId: string
  content: string
  imagePngBase64: string
}

export interface Payment {
  id: string
  participantId: string
  provider: string
  status: string
  amount?: number
  payableAmount?: number
  currency?: string
  reference?: string
  checkoutUrl?: string
}

export interface ExternalRefundAttempt {
  id: string
  paymentId: string
  amount: number
  currency?: string | null
  status: 'PENDING' | 'REFUNDED' | 'NOT_REFUNDED' | 'FAILED'
  paymentReference?: string
  providerReference?: string
  createdAt?: string
}

export interface RegistrationField {
  id: string
  raceId: string
  fieldKey: string
  label: string
  fieldType: 'TEXT' | 'SELECT' | 'CHECKBOX' | 'NUMBER'
  required: boolean
  options: string[]
  displayOrder: number
  active: boolean
  createdAt?: string
}

export interface RegistrationAnswer {
  fieldId: string
  fieldKey?: string
  label?: string
  value?: string
}

export interface Team {
  id: string
  raceId: string
  name: string
  clubName?: string
  status: 'OPEN' | 'LOCKED'
  captainUserId?: string
  memberCount: number
}

export interface Registration {
  id: string
  raceId: string
  raceName?: string
  raceDate?: string
  raceCity?: string
  userId?: string
  categoryId?: string
  bibNumber?: string
  status: string
  registrationDate?: string
  mediaPublicationConsent?: boolean
  publicLocationSharing?: boolean
  publicLocationSharingDecided?: boolean
  canWithdraw?: boolean
  checkInQrAvailable?: boolean
  emergencyContact?: { name?: string; phone?: string; relationship?: string }
  shirtSize?: string
  paymentStatus?: PaymentStatus
  paymentAmount?: number
  teamId?: string
  teamName?: string
  rejectionReason?: string
  waitlistPosition?: number
}

export type ParticipantStatus = 'REGISTERED' | 'CONFIRMED' | 'CHECKED_IN' | 'STARTED' | 'DNF' | 'DNS' | 'DISQUALIFIED' | 'FINISHED' | 'PENDING_REVIEW' | 'WAITLISTED' | 'REJECTED' | 'WITHDRAWN'
export type Gender = 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY'
export type ParticipantCredentialType = 'RFID_UHF_TIMING' | 'QR_TICKET' | 'NFC_GATE' | 'BARCODE_GATEPASS'
export type ParticipantCredentialStatus = 'ACTIVE' | 'REVOKED'

export interface ParticipantCredential {
  id: string
  type: ParticipantCredentialType
  value: string
  status: ParticipantCredentialStatus
  assignedAt?: string
  revokedAt?: string
}

export interface Participant {
  statusReason?: string | null
  id: string
  raceId: string
  categoryId?: string
  firstName: string
  lastName: string
  email: string
  phone?: string
  dateOfBirth?: string
  gender?: Gender
  nationality?: string
  bibNumber?: string
  rfidTag?: string
  status: ParticipantStatus
  emergencyContactName?: string
  emergencyContactPhone?: string
  emergencyContactRelation?: string
  bloodType?: string
  medicalConditions?: string
  allergies?: string
  clubName?: string
  teamName?: string
  registrationSource?: string
  registeredAt: string
  checkedInAt?: string
  isTrackingEnabled: boolean
  shirtSize?: string
  waiverAcceptedAt?: string
  waiverVersion?: string
  approvedAt?: string
  rejectionReason?: string
  waitlistPosition?: number
  paymentStatus?: PaymentStatus
  paymentReference?: string
  paymentAmount?: number
  paymentVerifiedAt?: string
  teamId?: string
  credentials?: ParticipantCredential[]
  lastLocation?: GpsLocation
}

export interface ImportJob {
  id: string
  raceId: string
  fileName: string
  status: string
  totalRows?: number
  processedRows?: number
  successCount?: number
  errorCount?: number
  errorMessage?: string
  rowErrors?: ImportRowError[]
  createdAt: string
  startedAt?: string
  completedAt?: string
}

export interface ImportRowError {
  row: number
  reason: string
}

export type CheckpointType = 'START' | 'INTERMEDIATE' | 'WATER_STATION' | 'MEDICAL' | 'FINISH'

export interface Checkpoint {
  id: string
  raceId: string
  name: string
  checkpointType: CheckpointType
  distanceFromStartKm?: number
  latitude?: number
  longitude?: number
  orderIndex: number
  cutoffTime?: string
  hasRfidReader: boolean
  hasQrScanner: boolean
  expectedPasses?: number
  minPassSeconds?: number
  firstPassIsStart?: boolean
  recordCount?: number
}

export type RecordMethod = 'RFID' | 'QR_CODE' | 'MANUAL' | 'GPS_AUTO'

export type SelfScanClaimReason = 'NO_RECENT_FIX' | 'OUT_OF_RANGE' | 'CHECKPOINT_NOT_LOCATED'
export type SelfScanClaimStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUPERSEDED'

export interface SelfScanClaim {
  id: string
  participantId: string
  participantName: string | null
  bibNumber: string | null
  checkpointId: string
  checkpointName: string | null
  claimedAt: string
  reason: SelfScanClaimReason
  distanceMeters: number | null
  fixAgeSeconds: number | null
  status: SelfScanClaimStatus
}

export interface CheckpointRecord {
  id: string
  participantId: string
  participantName?: string
  bibNumber?: string
  checkpointId: string
  raceId: string
  recordedAt: string
  recordMethod: RecordMethod
  recordedById?: string
  splitTime?: string
  elapsedTime?: string
  isVerified: boolean
  notes?: string
  adjustedRecordedAt?: string
  adjustmentReason?: string
  isCutoffMissed?: boolean
  passNumber?: number
  voidedAt?: string | null
  voidReason?: string | null
  participant?: Participant
}

export type RfidGatewayStatus = 'ONLINE' | 'DEGRADED' | 'OFFLINE'
export type RfidReaderStatus = 'ACTIVE' | 'REVOKED'

export interface RfidReader {
  id: string
  raceId: string
  checkpointId?: string
  name: string
  externalId: string
  status: RfidReaderStatus
  lastSeenAt?: string
  lastIp?: string
  gatewayName?: string
  gatewayStatus?: RfidGatewayStatus
  gatewayBacklog?: number
  firmwareVersion?: string
  hardwareModel?: string
  hardwareProfile?: string
  readerClass?: string
  lastError?: string
  lastHeartbeatAt?: string
  lastProcessedAt?: string
  clockOffsetMs?: number | null
  createdAt?: string
  updatedAt?: string
}

export interface RfidUnmatchedTag {
  rfidTag: string
  reads: number
  firstReadAt: string | null
  lastReadAt: string | null
}

export interface GunTime {
  startedAt: string | null
  scheduledStart: string | null
}

export type RfidReprocessScope = 'UNKNOWN_TAG' | 'IGNORED' | 'ERROR'

export interface RfidRaceOverview {
  totalReaders: number
  activeReaders: number
  onlineReaders: number
  degradedReaders: number
  offlineReaders: number
  totalEvents: number
  processedEvents: number
  queueDepth: number
  duplicateCount: number
  duplicateRate: number
  unknownCredentialCount: number
  unknownCredentialRate: number
  invalidReaderCount: number
  errorCount: number
  averageIngressLagMillis?: number
  oldestQueuedReadAgeSeconds?: number
  readerSilenceTimeoutSeconds: number
  gatewayBacklogDegradedThreshold: number
  readers?: RfidReaderBreakdown[]
  eventTrend?: RfidEventTrendPoint[]
}

export interface RfidReaderBreakdown {
  readerId: string
  name?: string
  checkpointId?: string
  status?: string
  gatewayStatus?: string
  backlog?: number
  lastHeartbeatAgeSeconds?: number
  firmwareVersion?: string
  hardwareModel?: string
  hardwareProfile?: string
  readerClass?: string
  lastError?: string
}

export interface RfidEventTrendPoint {
  bucket?: string
  total: number
  accepted: number
  duplicate: number
  unknownCredential: number
  error: number
}

export interface GpsLocation {
  id: string
  participantId: string
  raceId: string
  latitude: number
  longitude: number
  altitude?: number
  accuracy?: number
  speed?: number
  heading?: number
  batteryLevel?: number
  recordedAt: string
}

export interface RaceCategory {
  id: string
  raceId: string
  name: string
  description?: string
  minAge?: number
  maxAge?: number
  gender?: string
  bibPrefix?: string
  maxParticipants?: number
  registrationFee?: number
  earlyBirdFee?: number
  teamFee?: number
  participantCount?: number
}

export interface RaceStage {
  id: string
  raceId: string
  name: string
  sequence: number
  stageDate?: string
  startTime?: string
  distanceKm?: number
  routeDescription?: string
}

export interface RaceSponsor {
  id: string
  raceId: string
  name: string
  logoUrl?: string
  websiteUrl?: string
  tier?: string
  displayOrder: number
}

export interface ImportPreviewRow {
  rowNumber: number
  values: Record<string, string | null>
  errors: string[]
}

export interface ImportPreview {
  totalRows: number
  validRows: number
  duplicateRows: number
  rows: ImportPreviewRow[]
}

export interface TimingImportResult {
  totalRows: number
  imported: number
  errors: { rowNumber: number; message: string }[]
}

export interface RaceResult {
  id: string
  participantId: string
  raceId: string
  categoryId?: string
  status?: string
  gunTime?: string
  chipTime?: string
  overallPosition?: number
  genderPosition?: number
  categoryPosition?: number
  ageGroup?: string
  ageGroupPosition?: number
  medal?: string | null
  qualificationStatus?: string | null
  averagePace?: string
  averageSpeed?: number
  isOfficial: boolean
  isDisqualified: boolean
  disqualificationReason?: string
  penaltySeconds?: number
  participant?: Participant
}

export interface RaceResultPage {
  items: RaceResult[]
  page: number
  size: number
  totalElements: number
  totalPages: number
  revision: number
}

export interface AthleteHistoryEntry {
  raceId: string
  raceName: string
  raceDate?: string
  distanceKm?: number
  chipTime?: string
  overallPosition?: number
  categoryPosition?: number
  official: boolean
  disqualified: boolean
  medal?: string | null
  qualificationStatus?: string | null
}

export interface PersonalBest {
  distanceKm?: number
  chipTime?: string
  raceId: string
  raceName: string
  resultCount: number
}

export interface RankingEntry {
  name: string
  finishers: number
  totalSeconds: number
  totalTime?: string
  averageTime?: string
  bestTime?: string
}

export interface MediaItem {
  id: string
  raceId: string
  participantId?: string | null
  mediaType: string
  url: string
  thumbnailUrl?: string | null
  width?: number | null
  height?: number | null
  caption?: string | null
  status: string
  participantConsent?: boolean
  nonPersonAttested?: boolean
  publiclyVisible?: boolean
  createdAt?: string
}

export interface AdminPrivacyJob {
  id: string
  userId: string
  storageKey: string
  storageScope: string
  status: string
  attempts: number
  nextAttemptAt?: string
  createdAt?: string
}

export interface ReversalCase {
  paymentId: string
  raceId?: string | null
  raceName?: string | null
  participantId?: string | null
  participantName?: string | null
  provider?: string | null
  providerReference: string
  amount?: number | null
  currency?: string | null
  paymentStatus?: string | null
  observedAt?: string
  pendingRefundAttemptId?: string | null
}

export interface RaceAnalyticsSummary {
  totalRegistrations: number
  statusCounts: Record<string, number>
  paidCount: number
  unpaidCount: number
  refundedCount: number
  revenue: number
  completionRate: number
}

export interface Demographics {
  gender: Record<string, number>
  ageGroups: Record<string, number>
  countries: Record<string, number>
  shirtSizes: Record<string, number>
}

export interface RegistrationPoint {
  date: string
  count: number
}

export interface PromoCode {
  id: string
  raceId?: string | null
  code: string
  discountType: 'PERCENT' | 'FIXED'
  discountValue: number
  maxUses?: number | null
  usedCount: number
  active: boolean
  expiresAt?: string | null
}

export interface DashboardStats {
  totalRaces: number
  activeRaces: number
  totalParticipants: number
  liveTracking: number
  upcomingRaces: number
  completedToday: number
}

export interface LiveTrackingData {
  participantId: string
  bibNumber: string
  participantName: string
  latitude: number
  longitude: number
  speed: number
  lastCheckpoint?: string
  elapsedTime?: string
  recordedAt?: string | null
  status: ParticipantStatus
  predictedFinishTime?: string
  distanceRemaining?: number
  averagePace?: string
}

export interface PublicAthleteSummary {
  participantId: string
  participantName: string
  bibNumber?: string
  status: ParticipantStatus | string
  lastCheckpoint?: string
  elapsedTime?: string
  averagePace?: string
  predictedFinishTime?: string
  distanceRemaining?: number
}

export interface PublicRaceHub {
  raceId: string
  raceName: string
  status: RaceStatus | string
  raceDate?: string
  city?: string
  country?: string
  distanceKm?: number
  bannerImageUrl?: string
  logoUrl?: string
  posterUrl?: string
  earlyBirdEndsAt?: string
  earlyBirdFee?: number
  teamFee?: number
  bibPrefix?: string
  bibWidth?: number
  medalPlaces?: number
  bibTemplate?: string
  bibAccentColor?: string
  cancellationReason?: string
  cancelledAt?: string
  resultsPublished?: boolean
  registrationOpens?: string | null
  registrationCloses?: string | null
  maxParticipants?: number | null
  registrationFee?: number | null
  currency?: string | null
  isPublicRegistration?: boolean | null
  requireApproval?: boolean | null
  waitlistEnabled?: boolean | null
  requireWaiver?: boolean | null
  waiverVersion?: string | null
  waiverText?: string | null
  participantCount?: number | null
  categories?: RaceCategory[]
  leaderboard: PublicAthleteSummary[]
}

export interface PublicRaceResult {
  participantId: string
  participantName?: string | null
  bibNumber?: string | null
  status?: string | null
  totalTime?: string | null
  finishTime?: string | null
  category?: string | null
  overallPosition?: number | null
  genderPosition?: number | null
  categoryPosition?: number | null
  certificateToken?: string | null
}

export interface PublicRaceResultPage {
  items: PublicRaceResult[]
  page: number
  size: number
  totalElements: number
  totalPages: number
  revision: number
}

export interface PublicRaceLiveFeed {
  items: PublicAthleteSummary[]
  nextCursor?: string | null
  refreshedAt: string
}

export interface PublicCheckpointSplit {
  name?: string
  time?: string
  distanceMeters?: number
  durationSeconds?: number
  paceSecondsPerKm?: number
}

export interface TrackPoint {
  lat: number
  lng: number
  time?: string
  speed?: number
}

export interface PublicParticipantTrack {
  points: TrackPoint[]
}

export interface HeatCell {
  latitude: number
  longitude: number
  weight: number
}

export interface RoutePoint {
  sequence: number
  latitude: number
  longitude: number
  elevation?: number | null
}

export interface EmergencyAlert {
  id: string
  raceId: string
  participantId?: string | null
  participantName?: string | null
  latitude?: number | null
  longitude?: number | null
  message?: string | null
  status: string
  deliveryStatus?: string | null
  createdAt?: string
}

export interface FavoriteAthlete {
  raceId?: string
  raceName?: string
  participantId: string
  participantName?: string
  bibNumber?: string
  status?: string
  lastCheckpoint?: string
  distanceRemaining?: number
}

export interface PublicAthleteTracking {
  participantId: string
  participantName: string
  bibNumber?: string
  status: ParticipantStatus | string
  lastCheckpoint?: string
  elapsedTime?: string
  averagePace?: string
  predictedFinishTime?: string
  distanceRemaining?: number
  splits: PublicCheckpointSplit[]
}

export interface DeletionStatus {
  deletionRequested: boolean
  requestedAt?: string | null
  scheduledFor?: string | null
  blockers?: string[]
}

export interface NotificationPreference {
  emailEnabled: boolean
  pushEnabled: boolean
  smsEnabled: boolean
  whatsappEnabled: boolean
}

export interface ConsentState {
  dataProcessingConsentAt?: string | null
  marketingConsent: boolean
}

export interface RaceInsightsSummary {
  totalParticipants: number
  liveParticipants: number
  averagePaceSecondsPerKm: number
  predictedLeaderFinishTime?: string | null
  anomalyCount: number
  atRiskParticipants: number
  dropoutRiskPercent: number
}

export interface ParticipantAnomaly {
  participantId: string
  participantName?: string
  bibNumber?: string
  status?: string
  filteredGpsPoints: number
  missedCutoffs: number
  anomalyScore: number
}

export interface RfidReaderCreateResponse extends RfidReader {
  apiKey: string
}

export interface ResultIntegrity {
  latestVersion: number | null
  status: 'PROVISIONAL' | 'OFFICIAL' | 'SUPERSEDED' | null
  publishedAt: string | null
  certifiedAt: string | null
  contentSha256: string | null
  chainSha256: string | null
  chainValid: boolean
  publishedResultsIntact: boolean
  changedSincePublish: boolean
}

export interface ResultVersion {
  version: number
  status: 'PROVISIONAL' | 'OFFICIAL' | 'SUPERSEDED'
  resultCount: number
  contentSha256: string
  chainSha256: string
  publishedAt: string
  certifiedAt: string | null
}

export interface RaceWave {
  id: string
  name: string
  sortOrder: number
  scheduledStart: string | null
  startedAt: string | null
  participants: number
}

export interface TimingAnomaly {
  participantId: string
  participantName: string | null
  bibNumber: string | null
  type: 'MISSING_SPLIT' | 'IMPLAUSIBLE_SPLIT' | 'OUT_OF_ORDER'
  checkpointId: string
  checkpointName: string | null
  speedKmh: number | null
}

export interface ResultQuery {
  id: string
  raceId: string
  participantId: string
  participantName: string | null
  bibNumber: string | null
  checkpointId: string | null
  checkpointName: string | null
  message: string
  status: 'OPEN' | 'RESOLVED' | 'REJECTED'
  resolutionNote: string | null
  createdAt: string | null
  resolvedAt: string | null
}

export type TicketedEventStatus = 'DRAFT' | 'ON_SALE' | 'SALES_CLOSED' | 'COMPLETED' | 'CANCELLED'
export type TicketedEventVisibility = 'PUBLIC' | 'UNLISTED'
export type TicketTransferPolicy = 'NONE' | 'FACE_VALUE'
export type GatePassKind = 'STAFF' | 'VENDOR' | 'MEDIA' | 'CONTRACTOR' | 'VEHICLE' | 'GUEST'
export type EventStaffRole = 'MANAGER' | 'SCANNER'

export interface EventCategory {
  id: string
  code: string
  name: string
  active: boolean
  sortOrder: number
}

export interface EventCategoryInput {
  code: string
  name: string
  active?: boolean
  sortOrder?: number
}

export interface TicketedEvent {
  id: string
  category: EventCategory
  raceId: string | null
  raceName: string | null
  name: string
  description: string | null
  venueName: string | null
  venueAddress: string | null
  city: string | null
  country: string | null
  timezone: string
  startsAt: string
  endsAt: string
  status: TicketedEventStatus
  visibility: TicketedEventVisibility
  currency: string
  salesCloseMinutesBeforeStart: number
  complimentaryPassQuota: number | null
  canManage: boolean
  createdAt: string
}

export interface TicketedEventInput {
  categoryId: string
  raceId?: string | null
  name: string
  description?: string | null
  venueName?: string | null
  venueAddress?: string | null
  city?: string | null
  country?: string | null
  timezone: string
  startsAt: string
  endsAt: string
  visibility: TicketedEventVisibility
  currency: string
  salesCloseMinutesBeforeStart: number
  complimentaryPassQuota?: number | null
}

export interface EventZone {
  id: string
  name: string
}

export interface EventGate {
  id: string
  name: string
  active: boolean
  zones: EventZone[]
}

export interface EventGateInput {
  name: string
  active: boolean
  zoneIds: string[]
}

export interface TicketType {
  id: string
  name: string
  description: string | null
  price: number
  currency: string
  capacity: number | null
  soldCount: number
  heldCount: number
  remaining: number | null
  salesStart: string | null
  salesEnd: string | null
  minPerOrder: number
  maxPerOrder: number
  maxPerAccount: number | null
  transferPolicy: TicketTransferPolicy
  hidden: boolean
  active: boolean
  sortOrder: number
  zones: EventZone[]
}

export interface TicketTypeInput {
  name: string
  description?: string | null
  price: number
  capacity?: number | null
  salesStart?: string | null
  salesEnd?: string | null
  minPerOrder: number
  maxPerOrder: number
  maxPerAccount?: number | null
  transferPolicy: TicketTransferPolicy
  hidden: boolean
  active: boolean
  sortOrder: number
  zoneIds: string[]
}

export interface EventStaffMember {
  userId: string
  firstName: string
  lastName: string
  email: string
  role: EventStaffRole
  assignedAt: string
}

export interface GatePass {
  id: string
  kind: GatePassKind
  holderName: string
  organisation: string | null
  holderEmail: string | null
  vehicleRegistration: string | null
  validFrom: string
  validUntil: string
  status: 'ACTIVE' | 'REVOKED'
  zones: EventZone[]
  createdAt: string
  revokedAt: string | null
  revocationReason: string | null
}

export interface GatePassInput {
  kind: GatePassKind
  holderName: string
  organisation?: string | null
  holderEmail?: string | null
  vehicleRegistration?: string | null
  validFrom?: string | null
  validUntil?: string | null
  zoneIds: string[]
}

export interface GatePassCode {
  passId: string
  code: string
  imagePngBase64: string
}

export interface TicketScanEntry {
  id: string
  gateName: string | null
  credentialKind: 'TICKET' | 'PASS' | null
  credentialId: string | null
  result: string
  scannedByName: string | null
  scannedAt: string
}

export interface EventSalesSummary {
  currency: string
  ticketsSold: number
  ticketsHeld: number
  ticketsCheckedIn: number
  grossRevenue: number
  ticketTypes: TicketType[]
  activePassesByKind: Partial<Record<GatePassKind, number>>
}

export type TicketOrderStatus = 'PENDING_PAYMENT' | 'PAID' | 'EXPIRED' | 'FAILED' | 'PAID_UNFULFILLED'
export type TicketStatus = 'VALID' | 'CHECKED_IN' | 'VOID'

export interface PublicEventSummary {
  id: string
  name: string
  category: EventCategory
  raceId: string | null
  venueName: string | null
  city: string | null
  country: string | null
  timezone: string
  startsAt: string
  endsAt: string
  status: TicketedEventStatus
  currency: string
  fromPrice: number | null
  salesOpen: boolean
}

export interface PublicEventPage {
  content: PublicEventSummary[]
  number: number
  last: boolean
}

export interface PublicTicketType {
  id: string
  name: string
  description: string | null
  price: number
  currency: string
  remaining: number | null
  soldOut: boolean
  onSale: boolean
  salesStart: string | null
  salesEnd: string | null
  minPerOrder: number
  maxPerOrder: number
  zones: string[]
}

export interface PublicEvent {
  id: string
  name: string
  description: string | null
  category: EventCategory
  raceId: string | null
  venueName: string | null
  venueAddress: string | null
  city: string | null
  country: string | null
  timezone: string
  startsAt: string
  endsAt: string
  status: TicketedEventStatus
  currency: string
  salesOpen: boolean
  ticketTypes: PublicTicketType[]
}

export interface TicketOrderLineInput {
  ticketTypeId: string
  quantity: number
}

export interface TicketOrderInput {
  idempotencyKey: string
  lines: TicketOrderLineInput[]
}

export interface MyTicket {
  id: string
  eventId: string
  eventName: string
  eventStartsAt: string
  eventEndsAt: string
  venueName: string | null
  city: string | null
  timezone: string
  ticketTypeName: string
  zones: string[]
  holderName: string
  status: TicketStatus
  pricePaid: number
  currency: string
  checkedInAt: string | null
  code: string | null
}

export interface TicketOrder {
  id: string
  eventId: string
  eventName: string
  status: TicketOrderStatus
  totalAmount: number
  currency: string
  expiresAt: string
  checkoutUrl: string | null
  paidAt: string | null
  lines: { ticketTypeId: string; ticketTypeName: string; quantity: number; unitPrice: number }[]
  tickets: MyTicket[]
}

export interface TicketCode {
  ticketId: string
  code: string
  imagePngBase64: string
}
