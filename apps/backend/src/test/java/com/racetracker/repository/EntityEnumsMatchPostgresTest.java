package com.racetracker.repository;

import jakarta.persistence.Column;
import jakarta.persistence.EntityManager;
import jakarta.persistence.metamodel.EntityType;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@EnabledIfEnvironmentVariable(named = "FLYWAY_TEST_URL", matches = ".+")
class EntityEnumsMatchPostgresTest {
    @DynamicPropertySource
    static void postgres(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> System.getenv("FLYWAY_TEST_URL"));
        registry.add("spring.datasource.username", () -> System.getenv().getOrDefault("FLYWAY_TEST_USERNAME", ""));
        registry.add("spring.datasource.password", () -> System.getenv().getOrDefault("FLYWAY_TEST_PASSWORD", ""));
    }

    @Autowired EntityManager entityManager;
    @Autowired JdbcTemplate jdbc;

    @Test
    void everyEnumConstantMappedToAPostgresEnumExistsInTheDatabase() {
        Map<String, List<String>> labels = jdbc.query("""
                SELECT t.typname, e.enumlabel
                FROM pg_type t
                JOIN pg_enum e ON e.enumtypid = t.oid
                JOIN pg_namespace n ON n.oid = t.typnamespace
                WHERE n.nspname = current_schema()
                ORDER BY t.typname, e.enumsortorder
                """, (row, index) -> Map.entry(row.getString(1), row.getString(2)))
            .stream()
            .collect(Collectors.groupingBy(Map.Entry::getKey,
                Collectors.mapping(Map.Entry::getValue, Collectors.toList())));

        List<String> checked = new ArrayList<>();
        List<String> problems = new ArrayList<>();
        for (EntityType<?> entity : entityManager.getMetamodel().getEntities()) {
            for (Field field : entity.getJavaType().getDeclaredFields()) {
                Column column = field.getAnnotation(Column.class);
                if (column == null || !field.getType().isEnum() || !labels.containsKey(column.columnDefinition())) {
                    continue;
                }
                List<String> databaseValues = labels.get(column.columnDefinition());
                checked.add(entity.getName() + "." + field.getName());
                Arrays.stream(field.getType().getEnumConstants())
                    .map(constant -> ((Enum<?>) constant).name())
                    .filter(name -> !databaseValues.contains(name))
                    .forEach(name -> problems.add(entity.getName() + "." + field.getName() + " = " + name
                        + " is not a value of " + column.columnDefinition() + " " + databaseValues));
            }
        }

        assertThat(checked).contains("Race.raceType", "Race.status", "Participant.status");
        assertThat(problems).isEmpty();
    }
}
