package com.racetracker.dto.ticketing;

import jakarta.validation.constraints.*;

public record EventCategoryRequest(
    @NotBlank @Size(max = 40) @Pattern(regexp = "[A-Z][A-Z0-9_]*") String code,
    @NotBlank @Size(max = 80) String name,
    Boolean active,
    Integer sortOrder
) {
}
