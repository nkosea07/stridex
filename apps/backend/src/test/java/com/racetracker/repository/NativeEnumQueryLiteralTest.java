package com.racetracker.repository;

import jakarta.persistence.Entity;
import org.hibernate.annotations.JdbcType;
import org.hibernate.dialect.PostgreSQLEnumJdbcType;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.AnnotatedBeanDefinition;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.type.filter.AnnotationTypeFilter;
import org.springframework.core.type.filter.AssignableTypeFilter;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

class NativeEnumQueryLiteralTest {

    private static final Pattern ENUM_CONSTANT = Pattern.compile("(com\\.racetracker\\.model(?:\\.[A-Z]\\w*)+)\\.([A-Z][A-Z0-9_]*)\\b");

    @Test
    void jpqlQueriesBindNativePostgresEnumValuesAsParameters() throws ClassNotFoundException {
        Set<Class<?>> nativeEnums = nativeEnumTypes();
        assertThat(nativeEnums).isNotEmpty();

        List<String> literals = new ArrayList<>();
        for (Class<?> repository : scan(Repository.class, true)) {
            for (Method method : repository.getDeclaredMethods()) {
                Query query = method.getAnnotation(Query.class);
                if (query == null || query.nativeQuery()) {
                    continue;
                }
                Matcher matcher = ENUM_CONSTANT.matcher(query.value());
                while (matcher.find()) {
                    Class<?> type = resolve(matcher.group(1));
                    if (type != null && nativeEnums.contains(type)) {
                        literals.add(repository.getSimpleName() + "." + method.getName() + ": " + matcher.group());
                    }
                }
            }
        }

        assertThat(literals)
            .as("Hibernate casts these literals to the Java enum name, which is not the Postgres type; bind them as parameters")
            .isEmpty();
    }

    private static Set<Class<?>> nativeEnumTypes() throws ClassNotFoundException {
        Set<Class<?>> types = new HashSet<>();
        for (Class<?> entity : scan(Entity.class, false)) {
            for (Class<?> type = entity; type != null && type != Object.class; type = type.getSuperclass()) {
                for (Field field : type.getDeclaredFields()) {
                    JdbcType jdbcType = field.getAnnotation(JdbcType.class);
                    if (jdbcType != null && jdbcType.value() == PostgreSQLEnumJdbcType.class) {
                        types.add(field.getType());
                    }
                }
            }
        }
        return types;
    }

    private static List<Class<?>> scan(Class<?> marker, boolean interfaces) throws ClassNotFoundException {
        ClassPathScanningCandidateComponentProvider scanner = new ClassPathScanningCandidateComponentProvider(false) {
            @Override
            protected boolean isCandidateComponent(AnnotatedBeanDefinition definition) {
                return interfaces ? definition.getMetadata().isInterface() : super.isCandidateComponent(definition);
            }
        };
        scanner.addIncludeFilter(marker.isAnnotation()
            ? new AnnotationTypeFilter(marker.asSubclass(java.lang.annotation.Annotation.class))
            : new AssignableTypeFilter(marker));
        List<Class<?>> classes = new ArrayList<>();
        for (BeanDefinition definition : scanner.findCandidateComponents("com.racetracker")) {
            classes.add(Class.forName(definition.getBeanClassName()));
        }
        return classes;
    }

    private static Class<?> resolve(String name) {
        String candidate = name;
        while (candidate.lastIndexOf('.') > 0) {
            try {
                return Class.forName(candidate);
            } catch (ClassNotFoundException ignored) {
                int dot = candidate.lastIndexOf('.');
                candidate = candidate.substring(0, dot) + '$' + candidate.substring(dot + 1);
                if (!candidate.contains(".")) {
                    return null;
                }
            }
        }
        return null;
    }
}
