package com.racetracker.model;

import jakarta.persistence.Entity;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.type.filter.AnnotationTypeFilter;

import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class EntityBuilderDefaultsTest {

    @Test
    void buildersKeepTheFieldDefaultsDeclaredOnEachEntity() throws Exception {
        ClassPathScanningCandidateComponentProvider scanner = new ClassPathScanningCandidateComponentProvider(false);
        scanner.addIncludeFilter(new AnnotationTypeFilter(Entity.class));

        int checked = 0;
        List<String> missing = new ArrayList<>();
        for (BeanDefinition definition : scanner.findCandidateComponents("com.racetracker.model")) {
            Class<?> entity = Class.forName(definition.getBeanClassName());
            Method builder = builderMethod(entity);
            if (builder == null) {
                continue;
            }
            Constructor<?> constructor = entity.getDeclaredConstructor();
            constructor.setAccessible(true);
            Object constructed = constructor.newInstance();
            Object builderInstance = builder.invoke(null);
            Object built = builderInstance.getClass().getMethod("build").invoke(builderInstance);
            checked++;

            for (Field field : entity.getDeclaredFields()) {
                if (Modifier.isStatic(field.getModifiers())) {
                    continue;
                }
                field.setAccessible(true);
                if (field.get(constructed) != null && field.get(built) == null) {
                    missing.add(entity.getSimpleName() + "." + field.getName());
                }
            }
        }

        assertThat(checked).isPositive();
        assertThat(missing)
            .as("These fields have a default but the builder leaves them null; add @Builder.Default")
            .isEmpty();
    }

    private static Method builderMethod(Class<?> entity) {
        try {
            Method method = entity.getDeclaredMethod("builder");
            return Modifier.isStatic(method.getModifiers()) ? method : null;
        } catch (NoSuchMethodException ignored) {
            return null;
        }
    }
}
