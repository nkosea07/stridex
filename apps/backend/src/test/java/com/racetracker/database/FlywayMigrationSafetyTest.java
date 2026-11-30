package com.racetracker.database;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

class FlywayMigrationSafetyTest {

    static final Path MIGRATION_DIR = Path.of("src/main/resources/db/migration");
    static final int FIRST_RERUNNABLE_VERSION = 63;

    private static final Pattern VERSIONED = Pattern.compile("^V(\\d+)__.+\\.sql$");
    private static final Pattern DOLLAR_BLOCK = Pattern.compile("\\$([A-Za-z_]*)\\$.*?\\$\\1\\$", Pattern.DOTALL);

    private static final List<Rule> RERUNNABLE_RULES = List.of(
        new Rule("CREATE TABLE without IF NOT EXISTS", "\\bcreate\\s+table\\s+(?!if\\s+not\\s+exists)"),
        new Rule("CREATE INDEX without IF NOT EXISTS", "\\bcreate\\s+(unique\\s+)?index\\s+(?!if\\s+not\\s+exists)"),
        new Rule("CREATE SEQUENCE without IF NOT EXISTS", "\\bcreate\\s+sequence\\s+(?!if\\s+not\\s+exists)"),
        new Rule("ADD COLUMN without IF NOT EXISTS", "\\badd\\s+column\\s+(?!if\\s+not\\s+exists)"),
        new Rule("DROP without IF EXISTS",
            "\\bdrop\\s+(table|index|column|constraint|type|view|function|trigger|sequence)\\s+(?!if\\s+exists)"),
        new Rule("CREATE TYPE outside a guarded DO block", "\\bcreate\\s+type\\b"),
        new Rule("ADD CONSTRAINT outside a guarded DO block", "\\badd\\s+constraint\\b"),
        new Rule("ALTER TYPE ... ADD VALUE without IF NOT EXISTS", "\\badd\\s+value\\s+(?!if\\s+not\\s+exists)"),
        new Rule("RENAME outside a guarded DO block", "\\brename\\s+(to|column|value|constraint)\\b"),
        new Rule("CREATE FUNCTION/VIEW without OR REPLACE", "\\bcreate\\s+(function|view)\\b"),
        new Rule("CREATE TRIGGER outside a guarded DO block", "\\bcreate\\s+trigger\\b")
    );

    @Test
    void noMigrationNeedsToRunOutsideATransactionOrAssumesItsExtensionsAreMissing() throws IOException {
        List<String> problems = new ArrayList<>();
        for (Path migration : migrations()) {
            String sql = withoutComments(Files.readString(migration)).toLowerCase(Locale.ROOT);
            if (sql.matches("(?s).*\\bconcurrently\\b.*")) {
                problems.add(migration.getFileName() + ": CONCURRENTLY cannot run inside Flyway's migration transaction");
            }
            if (sql.matches("(?s).*\\bcreate\\s+extension\\s+(?!if\\s+not\\s+exists).*")) {
                problems.add(migration.getFileName() + ": CREATE EXTENSION must use IF NOT EXISTS");
            }
        }
        assertThat(problems).isEmpty();
    }

    @Test
    void migrationsFromV63OnCanRunAgainWithoutFailing() throws IOException {
        List<String> problems = new ArrayList<>();
        for (Path migration : rerunnableMigrations()) {
            String outsideGuards = DOLLAR_BLOCK.matcher(withoutComments(Files.readString(migration)).toLowerCase(Locale.ROOT))
                .replaceAll(" ");
            for (Rule rule : RERUNNABLE_RULES) {
                Matcher matcher = rule.pattern().matcher(outsideGuards);
                if (matcher.find()) {
                    problems.add(migration.getFileName() + ": " + rule.name());
                }
            }
            for (String statement : outsideGuards.split(";")) {
                if (statement.matches("(?s)\\s*insert\\s+into\\b.*") && !statement.contains("on conflict")
                    && !statement.contains("where not exists")) {
                    problems.add(migration.getFileName() + ": INSERT without ON CONFLICT or WHERE NOT EXISTS");
                }
            }
        }
        assertThat(problems).isEmpty();
    }

    @Test
    void theRulesCatchUnguardedStatements() {
        String unsafe = """
            CREATE TABLE things (id UUID);
            CREATE UNIQUE INDEX idx_things ON things (id);
            ALTER TABLE things ADD COLUMN name TEXT;
            ALTER TABLE things ADD CONSTRAINT ck_name CHECK (name <> '');
            DROP INDEX idx_old;
            CREATE TYPE mood AS ENUM ('ok');
            """.toLowerCase(Locale.ROOT);
        String safe = """
            CREATE TABLE IF NOT EXISTS things (id UUID, CONSTRAINT ck_id CHECK (id IS NOT NULL));
            CREATE UNIQUE INDEX IF NOT EXISTS idx_things ON things (id);
            ALTER TABLE things ADD COLUMN IF NOT EXISTS name TEXT;
            DROP INDEX IF EXISTS idx_old;
            DO $$ BEGIN
                IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'mood') THEN
                    CREATE TYPE mood AS ENUM ('ok');
                END IF;
            END $$;
            """.toLowerCase(Locale.ROOT);

        assertThat(RERUNNABLE_RULES.stream().filter(rule -> rule.pattern().matcher(unsafe).find()).map(Rule::name))
            .contains("CREATE TABLE without IF NOT EXISTS", "CREATE INDEX without IF NOT EXISTS",
                "ADD COLUMN without IF NOT EXISTS", "ADD CONSTRAINT outside a guarded DO block",
                "DROP without IF EXISTS", "CREATE TYPE outside a guarded DO block");
        String safeOutsideGuards = DOLLAR_BLOCK.matcher(safe).replaceAll(" ");
        assertThat(RERUNNABLE_RULES.stream().filter(rule -> rule.pattern().matcher(safeOutsideGuards).find())).isEmpty();
    }

    static List<Path> rerunnableMigrations() throws IOException {
        return migrations().stream().filter(path -> version(path) >= FIRST_RERUNNABLE_VERSION).toList();
    }

    static List<Path> migrations() throws IOException {
        try (Stream<Path> files = Files.list(MIGRATION_DIR)) {
            return files.filter(path -> VERSIONED.matcher(path.getFileName().toString()).matches())
                .sorted((a, b) -> Integer.compare(version(a), version(b)))
                .toList();
        }
    }

    static int version(Path migration) {
        Matcher matcher = VERSIONED.matcher(migration.getFileName().toString());
        if (!matcher.matches()) {
            throw new IllegalArgumentException("Not a versioned migration: " + migration);
        }
        return Integer.parseInt(matcher.group(1));
    }

    static String withoutComments(String sql) {
        return sql.replaceAll("(?s)/\\*.*?\\*/", " ").replaceAll("--[^\\n]*", " ");
    }

    private record Rule(String name, Pattern pattern) {
        Rule(String name, String regex) {
            this(name, Pattern.compile(regex, Pattern.CASE_INSENSITIVE | Pattern.DOTALL));
        }
    }
}
