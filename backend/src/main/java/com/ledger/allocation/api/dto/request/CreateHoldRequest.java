package com.ledger.allocation.api.dto.request;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;

import java.util.List;
import java.util.Map;

/**
 * PS-02 contract: { slotId, userId, quantity }.
 * seatIds is used for seat-map events with manual seat picking.
 * tierQuantities (e.g. {"VIP Pit": 2, "Gold Stand": 1}) is used for multi-tier events where seats are auto-assigned.
 * userId is ignored when the caller is logged in (taken from the JWT instead).
 */
public record CreateHoldRequest(
        @NotNull Long slotId,
        String userId,
        int quantity,
        List<String> seatIds,
        Map<String, Integer> tierQuantities) {

    public CreateHoldRequest(Long slotId, String userId, int quantity, List<String> seatIds) {
        this(slotId, userId, quantity, seatIds, null);
    }

    @JsonIgnore
    @AssertTrue(message = "quantity must be between 1 and 20")
    public boolean isQuantityValid() {
        if (tierQuantities == null || tierQuantities.isEmpty()) {
            return quantity >= 1 && quantity <= 20;
        }
        int sum = 0;
        for (Integer count : tierQuantities.values()) {
            if (count == null || count < 0) {
                return false;
            }
            sum += count;
        }
        return sum >= 1 && sum <= 20;
    }
}
