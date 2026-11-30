package com.racetracker.dto.ticketing;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;

public record GatePassBulkRequest(
    @NotEmpty @Size(max = 500) List<@Valid GatePassRequest> passes
) {
}
