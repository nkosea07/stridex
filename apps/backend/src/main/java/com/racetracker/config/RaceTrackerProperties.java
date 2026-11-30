package com.racetracker.config;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Component
@ConfigurationProperties(prefix = "racetracker")
@Getter
@Setter
public class RaceTrackerProperties {

    private Api api = new Api();
    private Bib bib = new Bib();
    private Tracking tracking = new Tracking();
    private Email email = new Email();
    private Storage storage = new Storage();
    private Rfid rfid = new Rfid();
    private Push push = new Push();
    private Payments payments = new Payments();
    private Notifications notifications = new Notifications();
    private OAuth oauth = new OAuth();
    private Privacy privacy = new Privacy();
    private Mobile mobile = new Mobile();
    private I18n i18n = new I18n();
    private Ticketing ticketing = new Ticketing();

    @Getter
    @Setter
    public static class Api {
        private String version;
    }

    @Getter
    @Setter
    public static class Storage {
        private String uploadDir = "uploads";
        private String provider = "local";
        private Aws aws = new Aws();
        private Minio minio = new Minio();
    }

    @Getter
    @Setter
    public static class Aws {
        private boolean enabled = false;
        private String bucket;
        private String region = "us-east-1";
        private String endpoint;
        private String accessKey;
        private String secretKey;
        private boolean pathStyleAccess = false;
    }

    @Getter
    @Setter
    public static class Minio {
        private boolean enabled = false;
        private String bucket;
        private String region = "us-east-1";
        private String endpoint;
        private String accessKey;
        private String secretKey;
        private boolean pathStyleAccess = true;
    }

    @Getter
    @Setter
    public static class Bib {
        private int qrCodeSize;
        private String defaultPrefix;
    }

    @Getter
    @Setter
    public static class Tracking {
        private int gpsUpdateIntervalSeconds;
        private int checkpointRadiusMeters;
        private double accuracyThresholdMeters = 100;
        private double maxPlausibleSpeedKmh = 60;
        private double smoothingFactor = 0.4;
        private double minDistanceForAccumulationMeters = 5;
        private int maxTrackPoints = 1000;
        private int heatmapScale = 3;
        private int heatmapMinParticipants = 3;
        private int retentionDays = 0;
        private int maxClockSkewSeconds = 120;
        private int selfScanMaxFixAgeSeconds = 120;
        private int selfScanAccuracyAllowanceMeters = 50;
        private double maxPlausibleSplitSpeedKmh = 30;
        private int retentionBatchSize = 5000;
        private int retentionMaxBatchesPerRun = 200;
        private int publicClientRequestsPerMinute = 120;
        private int publicAddressRequestsPerMinute = 1200;
    }

    @Getter
    @Setter
    public static class Email {
        private boolean enabled = false;
        private String fromAddress;
        private String fromName;
        private String frontendBaseUrl = "http://localhost:5173";
        private String verificationPath = "/verify-email";
        private String resetPasswordPath = "/reset-password";
    }

    @Getter
    @Setter
    public static class Rfid {
        private boolean simulationEnabled = true;
        private String streamKey = "race.rfid.ingest";
        private String consumerGroup = "race-tracker-rfid";
        private String consumerName = "backend-worker";
        private int workerBatchSize = 50;
        private long workerPollTimeoutMillis = 1000;
        private long workerFixedDelayMillis = 500;
        private long recoveryFixedDelayMillis = 5000;
        private int readerSilenceTimeoutSeconds = 120;
        private int gatewayBacklogDegradedThreshold = 100;
        private long clockSkewDegradedThresholdMs = 2000;
        private long maxFutureReadSkewMs = 5000;
    }

    @Getter
    @Setter
    public static class Push {
        private boolean enabled = false;
        private String serviceAccountJson;
        private String projectId;
        private Apns apns = new Apns();
    }

    @Getter
    @Setter
    public static class Apns {
        private String keyId;
        private String teamId;
        private String privateKey;
        private String bundleId = "com.racetracker.app";
        private boolean sandbox = false;

        public boolean isConfigured() {
            return hasText(keyId) && hasText(teamId) && hasText(privateKey) && hasText(bundleId);
        }

        private static boolean hasText(String value) {
            return value != null && !value.isBlank();
        }
    }

    @Getter
    @Setter
    public static class Ticketing {
        private String signingSeed;
        private int holdMinutes = 10;
        private int paymentGraceMinutes = 30;
        private int maxPendingOrdersPerBuyer = 3;
        private int maxTicketsPerOrder = 20;
        private int admissionOpensHoursBeforeStart = 24;
        private int admissionClosesHoursAfterEnd = 6;
    }

    @Getter
    @Setter
    public static class Payments {
        private boolean enabled = false;
        private String baseUrl = "https://api.test.sandbox.pesepay.com/payments-engine/v1";
        private String integrationKey;
        private String encryptionKey;
        private String currency = "USD";
        private String resultUrl;
        private String returnUrl;
        private String refundPath = "/payments/refund";
    }

    @Getter
    @Setter
    public static class Notifications {
        private boolean smsEnabled = false;
        private boolean whatsappEnabled = false;
        private String whatsappPhoneNumberId;
        private String whatsappAccessToken;
        private String whatsappVerifyToken;
        private String whatsappAppSecret;
        private String whatsappApiVersion = "v23.0";
        private String whatsappDefaultTemplate = "race_update";
        private String whatsappLanguageCode = "en_US";
    }

    @Getter
    @Setter
    public static class OAuth {
        private boolean enabled = true;
        private String googleClientId;
    }

    @Getter
    @Setter
    public static class Privacy {
        private int deletionGraceDays = 30;
    }

    @Getter
    @Setter
    public static class I18n {
        private java.util.List<String> supportedLocales = new java.util.ArrayList<>(java.util.List.of("en"));
    }

    @Getter
    @Setter
    public static class Mobile {
        private String minimumVersion = "";
        private String latestVersion = "";
        private String iosStoreUrl = "";
        private String androidStoreUrl = "";
    }
}
