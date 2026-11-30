package com.racetracker.database;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class FlywayMigrationRerunPostgresTest {

    @Test
    @EnabledIfEnvironmentVariable(named = "FLYWAY_TEST_URL", matches = ".+")
    void guardedMigrationsCanRunAgainOnAMigratedDatabase() throws Exception {
        String url = System.getenv("FLYWAY_TEST_URL");
        String username = System.getenv().getOrDefault("FLYWAY_TEST_USERNAME", "");
        String password = System.getenv().getOrDefault("FLYWAY_TEST_PASSWORD", "");

        try (Connection connection = DriverManager.getConnection(url, username, password);
             Statement statement = connection.createStatement()) {
            statement.execute("DROP EXTENSION IF EXISTS postgis_tiger_geocoder CASCADE");
            statement.execute("DROP EXTENSION IF EXISTS postgis_topology CASCADE");
            statement.execute("DROP EXTENSION IF EXISTS fuzzystrmatch CASCADE");
            statement.execute("DROP EXTENSION IF EXISTS postgis CASCADE");
        }
        Flyway flyway = Flyway.configure()
            .dataSource(url, username, password)
            .locations("classpath:db/migration")
            .validateOnMigrate(true)
            .cleanDisabled(false)
            .load();
        flyway.clean();
        assertThat(flyway.migrate().success).isTrue();

        List<Path> guarded = FlywayMigrationSafetyTest.rerunnableMigrations();
        assertThat(guarded).isNotEmpty();
        long categoriesBefore = count(url, username, password, "SELECT count(*) FROM event_categories");

        List<String> failures = new ArrayList<>();
        try (Connection connection = DriverManager.getConnection(url, username, password)) {
            connection.setAutoCommit(false);
            for (Path migration : guarded) {
                try (Statement statement = connection.createStatement()) {
                    statement.execute(Files.readString(migration));
                    connection.commit();
                } catch (Exception e) {
                    connection.rollback();
                    failures.add(migration.getFileName() + ": " + e.getMessage());
                }
            }
        }

        assertThat(failures).isEmpty();
        flyway.validate();
        assertThat(count(url, username, password, "SELECT count(*) FROM event_categories")).isEqualTo(categoriesBefore);
        assertThat(count(url, username, password, """
            SELECT count(*) FROM information_schema.tables
            WHERE table_schema = current_schema()
              AND table_name IN ('ticketed_events', 'ticket_types', 'ticket_orders', 'tickets', 'event_gate_passes', 'ticket_scans')
            """)).isEqualTo(6);
    }

    private static long count(String url, String username, String password, String sql) throws Exception {
        try (Connection connection = DriverManager.getConnection(url, username, password);
             Statement statement = connection.createStatement();
             ResultSet result = statement.executeQuery(sql)) {
            result.next();
            return result.getLong(1);
        }
    }
}
