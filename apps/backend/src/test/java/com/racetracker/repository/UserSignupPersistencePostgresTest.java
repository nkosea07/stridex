package com.racetracker.repository;

import com.racetracker.model.User;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@EnabledIfEnvironmentVariable(named = "FLYWAY_TEST_URL", matches = ".+")
class UserSignupPersistencePostgresTest {
    @DynamicPropertySource
    static void postgres(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> System.getenv("FLYWAY_TEST_URL"));
        registry.add("spring.datasource.username", () -> System.getenv().getOrDefault("FLYWAY_TEST_USERNAME", ""));
        registry.add("spring.datasource.password", () -> System.getenv().getOrDefault("FLYWAY_TEST_PASSWORD", ""));
    }

    @Autowired UserRepository users;
    @Autowired EntityManager entityManager;
    @Autowired JdbcTemplate jdbc;

    @Test
    void userBuiltWithoutOptionalFlagsIsStoredWithTheirDefaults() {
        User user = users.saveAndFlush(User.builder()
            .email("signup-" + UUID.randomUUID() + "@example.test")
            .passwordHash("not-a-real-hash")
            .firstName("Signup")
            .lastName("Runner")
            .build());
        entityManager.clear();

        Map<String, Object> row = jdbc.queryForMap(
            "SELECT role::text AS role, is_active, email_verified, failed_login_attempts, marketing_consent FROM users WHERE id = ?",
            user.getId());
        assertThat(row).containsEntry("role", "ATHLETE")
            .containsEntry("is_active", true)
            .containsEntry("email_verified", false)
            .containsEntry("failed_login_attempts", 0)
            .containsEntry("marketing_consent", false);
    }
}
