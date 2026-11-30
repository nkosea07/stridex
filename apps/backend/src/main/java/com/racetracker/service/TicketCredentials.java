package com.racetracker.service;

import com.racetracker.config.RaceTrackerProperties;
import com.racetracker.model.TicketScan;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.NamedParameterSpec;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;

@Component
public class TicketCredentials {

    static final String PREFIX = "RT1";
    private static final int SEED_LENGTH = 32;
    private static final int MAX_CODE_LENGTH = 400;
    private static final Base64.Encoder ENCODER = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder DECODER = Base64.getUrlDecoder();

    public record Credential(TicketScan.CredentialKind kind, UUID id, UUID eventId, int version) {
    }

    private final PrivateKey privateKey;
    private final PublicKey publicKey;

    public TicketCredentials(RaceTrackerProperties properties, @Value("${jwt.secret:}") String jwtSecret) {
        KeyPair keyPair = keyPairFromSeed(resolveSeed(properties.getTicketing().getSigningSeed(), jwtSecret));
        this.privateKey = keyPair.getPrivate();
        this.publicKey = keyPair.getPublic();
    }

    public String issue(TicketScan.CredentialKind kind, UUID id, UUID eventId, int version) {
        byte[] payload = String.join("|", kind.name(), id.toString(), eventId.toString(), Integer.toString(version))
            .getBytes(StandardCharsets.UTF_8);
        try {
            Signature signer = Signature.getInstance("Ed25519");
            signer.initSign(privateKey);
            signer.update(payload);
            return PREFIX + "." + ENCODER.encodeToString(payload) + "." + ENCODER.encodeToString(signer.sign());
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Ticket code could not be signed", e);
        }
    }

    public Optional<Credential> verify(String code) {
        if (code == null || code.length() > MAX_CODE_LENGTH) {
            return Optional.empty();
        }
        String[] parts = code.trim().split("\\.", -1);
        if (parts.length != 3 || !PREFIX.equals(parts[0])) {
            return Optional.empty();
        }
        try {
            byte[] payload = DECODER.decode(parts[1]);
            byte[] signature = DECODER.decode(parts[2]);
            Signature verifier = Signature.getInstance("Ed25519");
            verifier.initVerify(publicKey);
            verifier.update(payload);
            if (!verifier.verify(signature)) {
                return Optional.empty();
            }
            String[] fields = new String(payload, StandardCharsets.UTF_8).split("\\|", -1);
            if (fields.length != 4) {
                return Optional.empty();
            }
            return Optional.of(new Credential(TicketScan.CredentialKind.valueOf(fields[0]),
                UUID.fromString(fields[1]), UUID.fromString(fields[2]), Integer.parseInt(fields[3])));
        } catch (IllegalArgumentException | GeneralSecurityException e) {
            return Optional.empty();
        }
    }

    public String publicKeyBase64() {
        return Base64.getEncoder().encodeToString(publicKey.getEncoded());
    }

    static byte[] resolveSeed(String configuredSeed, String jwtSecret) {
        if (configuredSeed != null && !configuredSeed.isBlank()) {
            byte[] seed;
            try {
                seed = Base64.getDecoder().decode(configuredSeed.trim());
            } catch (IllegalArgumentException e) {
                throw new IllegalStateException("TICKET_SIGNING_SEED must be base64", e);
            }
            if (seed.length != SEED_LENGTH) {
                throw new IllegalStateException("TICKET_SIGNING_SEED must decode to 32 bytes");
            }
            return seed;
        }
        if (jwtSecret == null || jwtSecret.isBlank()) {
            throw new IllegalStateException("Ticket signing needs TICKET_SIGNING_SEED or a JWT secret to derive from");
        }
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(jwtSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return mac.doFinal("racetracker-ticket-signing-v1".getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Ticket signing seed could not be derived", e);
        }
    }

    static KeyPair keyPairFromSeed(byte[] seed) {
        try {
            KeyPairGenerator generator = KeyPairGenerator.getInstance("Ed25519");
            generator.initialize(NamedParameterSpec.ED25519, new SeedRandom(seed));
            return generator.generateKeyPair();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Ticket signing key could not be created", e);
        }
    }

    private static final class SeedRandom extends SecureRandom {
        private final byte[] seed;

        private SeedRandom(byte[] seed) {
            this.seed = seed.clone();
        }

        @Override
        public void nextBytes(byte[] bytes) {
            if (bytes.length != seed.length) {
                throw new IllegalStateException("Unexpected key length requested");
            }
            System.arraycopy(seed, 0, bytes, 0, bytes.length);
        }
    }
}
