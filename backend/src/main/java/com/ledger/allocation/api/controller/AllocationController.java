package com.ledger.allocation.api.controller;

import com.ledger.allocation.api.dto.request.CreateHoldRequest;
import com.ledger.allocation.api.dto.response.ConfirmResponse;
import com.ledger.allocation.api.dto.response.HoldResponse;
import com.ledger.allocation.security.CurrentUser;
import com.ledger.allocation.service.AllocationService;
import com.ledger.allocation.service.IdempotencyService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * PS-02 contract:
 *   POST /api/v1/allocations/holds                  (Idempotency-Key) -> 201 { holdId, status, expiresAt }
 *   POST /api/v1/allocations/holds/{holdId}/confirm (Idempotency-Key) -> 200 { bookingId, status }
 */
@RestController
@RequestMapping("/api/v1/allocations")
public class AllocationController {

    private final AllocationService allocation;
    private final IdempotencyService idempotency;
    private final CurrentUser currentUser;

    public AllocationController(AllocationService allocation, IdempotencyService idempotency, CurrentUser currentUser) {
        this.allocation = allocation;
        this.idempotency = idempotency;
        this.currentUser = currentUser;
    }

    @PostMapping("/holds")
    public ResponseEntity<HoldResponse> createHold(@RequestHeader("Idempotency-Key") String idempotencyKey,
                                                   @Valid @RequestBody CreateHoldRequest request) {
        String userId = currentUser.resolve(request.userId());
        return idempotency.execute(idempotencyKey, "POST /allocations/holds", request, HoldResponse.class,
                () -> ResponseEntity.status(HttpStatus.CREATED).body(allocation.createHold(request, userId)));
    }

    @PostMapping("/holds/{holdId}/confirm")
    public ResponseEntity<ConfirmResponse> confirm(@RequestHeader("Idempotency-Key") String idempotencyKey,
                                                   @PathVariable Long holdId,
                                                   @RequestParam(required = false) String userId) {
        String owner = currentUser.resolveOrNull(userId);
        return idempotency.execute(idempotencyKey, "POST /allocations/holds/{id}/confirm", Map.of("holdId", holdId),
                ConfirmResponse.class, () -> ResponseEntity.ok(allocation.confirm(holdId, owner, null)));
    }

    @PostMapping("/holds/{holdId}/release")
    public HoldResponse release(@PathVariable Long holdId, @RequestParam(required = false) String userId) {
        return allocation.release(holdId, currentUser.resolveOrNull(userId));
    }

    /** Ghost hold: extra time to pay, once per hold. */
    @PostMapping("/holds/{holdId}/extend")
    public HoldResponse extend(@PathVariable Long holdId, @RequestParam(required = false) String userId) {
        return allocation.extend(holdId, currentUser.resolveOrNull(userId));
    }

    @GetMapping("/holds/{holdId}")
    public HoldResponse get(@PathVariable Long holdId) {
        return allocation.getHold(holdId);
    }

    @GetMapping("/holds")
    public List<HoldResponse> activeHolds(@RequestParam(required = false) String userId) {
        return allocation.activeHolds(currentUser.resolve(userId));
    }
}
