package com.ledger.allocation.api.controller;

import com.ledger.allocation.api.dto.request.PaymentRequest;
import com.ledger.allocation.api.dto.request.RefundRequest;
import com.ledger.allocation.api.dto.response.ConfirmResponse;
import com.ledger.allocation.api.dto.response.PaymentResponse;
import com.ledger.allocation.api.dto.response.RefundResponse;
import com.ledger.allocation.security.CurrentUser;
import com.ledger.allocation.service.IdempotencyService;
import com.ledger.allocation.service.PaymentService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Demo payment: charges, then confirms the hold. Same Idempotency-Key = no double charge. */
@RestController
@RequestMapping("/api/v1")
public class PaymentController {

    private final PaymentService payments;
    private final IdempotencyService idempotency;
    private final CurrentUser currentUser;

    public PaymentController(PaymentService payments, IdempotencyService idempotency, CurrentUser currentUser) {
        this.payments = payments;
        this.idempotency = idempotency;
        this.currentUser = currentUser;
    }

    @PostMapping("/payments")
    public ResponseEntity<PaymentResponse> pay(@RequestHeader("Idempotency-Key") String idempotencyKey,
                                               @Valid @RequestBody PaymentRequest request) {
        String owner = currentUser.resolveOrNull(request.userId());
        return idempotency.execute(idempotencyKey, "POST /payments", request, PaymentResponse.class,
                () -> ResponseEntity.ok(payments.pay(request, owner)));
    }

    @GetMapping("/bookings/{bookingId}")
    public ConfirmResponse booking(@PathVariable String bookingId) {
        return payments.getBooking(bookingId);
    }

    @PostMapping("/bookings/{bookingId}/refund")
    public ResponseEntity<RefundResponse> refund(
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @PathVariable String bookingId,
            @RequestBody(required = false) RefundRequest request) {
        String owner = currentUser.resolveOrNull(request == null ? null : request.userId());
        if (idempotencyKey != null && !idempotencyKey.isBlank()) {
            Map<String, Object> keyPayload = new LinkedHashMap<>();
            keyPayload.put("bookingId", bookingId);
            keyPayload.put("request", request);
            return idempotency.execute(idempotencyKey, "POST /bookings/{id}/refund", keyPayload, RefundResponse.class,
                    () -> ResponseEntity.ok(payments.refund(bookingId, request, owner)));
        }
        return ResponseEntity.ok(payments.refund(bookingId, request, owner));
    }

    @GetMapping("/bookings/{bookingId}/refunds")
    public List<RefundResponse> bookingRefunds(@PathVariable String bookingId,
                                               @RequestParam(required = false) String userId) {
        return payments.refundsForBooking(bookingId, currentUser.resolveOrNull(userId));
    }
}
